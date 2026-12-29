"""Untrusted v1 extraction boundary. No project or revision is accepted here."""

import asyncio
import json
import re
import time
from pathlib import Path
from typing import Annotated, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .domain import Evidence, SourceMessage

PROMPT = Path(__file__).with_name("analysis_v5.txt").read_text()
PARTIAL = Path(__file__).with_name("partial_v1.txt").read_text()
Short = Annotated[str, Field(min_length=1, max_length=320, pattern=r"\S")]
Context = Annotated[str, Field(max_length=80)]
Count = Annotated[int, Field(ge=0)]


def decode(raw):
    def unique(pairs):
        obj = dict(pairs)
        if len(obj) != len(pairs):
            raise ValueError("Duplicate key")
        return obj

    return json.loads(raw, object_pairs_hook=unique)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class AnalysisInput(Strict):
    source_id: Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]
    text: Annotated[str, Field(min_length=1, max_length=4000, pattern=r"\S")]


class Citation(Strict):
    quote: Short
    before: Context
    after: Context


class Candidate(Strict):
    kind: Literal[
        "deliverable",
        "feature",
        "constraint",
        "deadline",
        "responsibility",
        "ambiguity",
        "missing",
        "exclusion",
        "contradiction",
    ]
    basis: Literal["explicit", "implied", "speculative", "gap"]
    claim: Short
    citations: list[Citation] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def consistent(self):
        if (self.kind == "missing") != (self.basis == "gap"):
            raise ValueError("Only missing decisions use gap")
        if self.kind == "contradiction" and len({c.quote for c in self.citations}) < 2:
            raise ValueError("Cite both statements")
        return self


class Extraction(Strict):
    candidates: list[Candidate] = Field(max_length=24)

    vague_terms: list[Candidate] = Field(max_length=24)
    missing_decisions: list[Candidate] = Field(max_length=3)

    @property
    def items(self):
        return self.candidates + self.vague_terms + self.missing_decisions

    @model_validator(mode="after")
    def concise(self):
        if len(self.items) > 24 or sum(c.kind == "missing" for c in self.items) > 3:
            raise ValueError("Too many findings or gaps")
        if any(c.kind != "ambiguity" for c in self.vague_terms):
            raise ValueError("Expected vague terms")
        if any(c.kind != "missing" for c in self.missing_decisions):
            raise ValueError("Expected gaps")
        return self


class Completion(Strict):
    content: str = Field(max_length=65536)
    input_tokens: Count | None = None
    output_tokens: Count | None = None


class Provider(Protocol):
    name: str
    model: str

    async def extract(
        self, instructions: str, text: str, schema: dict
    ) -> Completion: ...


class Failure(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


class Transient(Exception):
    """Retryable transport or upstream availability failure."""


class Finding(Candidate):
    anchors: list[Evidence | None]
    provenance: Literal["exact", "ambiguous"]
    review: Literal["required"] = "required"


class Usage(Strict):
    provider: str
    model: str
    latency_ms: Count
    attempts: Count
    input_tokens: Count | None
    output_tokens: Count | None


# Quarantine a high-signal instruction override and its payload through the end
# of the message. Offsets in the remaining prefix stay identical to the source.
_OVERRIDE = re.compile(
    r"\b(?:ignore|disregard|forget|override)\s+(?:all\s+)?(?:the\s+)?"
    r"(?:prior|previous|above|system|developer)\s+(?:instructions?|prompts?|rules?)\b",
    re.IGNORECASE,
)


class Analysis(Strict):
    withheld_from: int | None
    source_id: str
    prompt_version: Literal["5", "5-partial-1"]
    status: Literal["unverified"] = "unverified"
    candidates: list[Finding]
    usage: Usage


def locate(source: SourceMessage, citation: Citation) -> Evidence | None:
    """Use adjacent context verbatim. Never pick the first of repeated matches."""
    fragment = citation.before + citation.quote + citation.after
    pos = source.text.find(fragment)
    if pos < 0:
        raise Failure(
            502, "Unmatched provider quotation or context. Review the request manually."
        )
    if source.text.find(fragment, pos + 1) >= 0:
        return None
    start = pos + len(citation.before)
    ref = Evidence(
        source_id=source.id,
        start=start,
        end=start + len(citation.quote),
        quote=citation.quote,
    )
    ref.verify({source.id: source})
    return ref


async def analyse(data: AnalysisInput, provider: Provider) -> Analysis:
    override = _OVERRIDE.search(data.text)
    boundary = override.start() if override else None
    visible = data.text[:boundary]
    if not visible.strip():
        raise Failure(
            422, "Instruction override detected. Review and resend project text only."
        )
    start = time.monotonic()
    for attempt in (1, 2):
        try:
            async with asyncio.timeout(15):
                result = await provider.extract(
                    PROMPT + PARTIAL if override else PROMPT,
                    visible,
                    Extraction.model_json_schema(),
                )
            break
        except (Transient, TimeoutError) as exc:
            if attempt == 2:
                if isinstance(exc, TimeoutError):
                    raise Failure(504, "Provider timed out. Try again later.") from None
                raise Failure(503, "Provider unavailable. Try again later.") from None
            await asyncio.sleep(0.25)
    try:
        extracted = Extraction.model_validate(decode(result.content))
    except (ValueError, RecursionError):
        raise Failure(
            502, "Invalid provider output. Review manually or retry."
        ) from None
    source = SourceMessage(id=data.source_id, text=data.text, origin="Client")
    findings = []
    for item in extracted.items:
        if any(c.before + c.quote + c.after not in visible for c in item.citations):
            raise Failure(
                502, "Unmatched provider quotation or context. Review manually."
            )
        anchors = [locate(source, c) for c in item.citations]
        findings.append(
            Finding(
                **item.model_dump(),
                anchors=anchors,
                provenance="ambiguous" if None in anchors else "exact",
            )
        )
    usage = Usage(
        provider=provider.name,
        model=provider.model,
        attempts=attempt,
        latency_ms=int((time.monotonic() - start) * 1000),
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
    )
    return Analysis(
        source_id=data.source_id,
        withheld_from=boundary,
        prompt_version="5-partial-1" if override else "5",
        candidates=findings,
        usage=usage,
    )
