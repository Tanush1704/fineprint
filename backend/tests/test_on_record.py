"""Synthetic evidence only. No network or production data."""

import asyncio
import json

import httpx
import pytest
from pydantic import ValidationError

from app import main
from app.analysis import Completion, Failure, Finding, Transient
from app.domain import ProjectState, SourceMessage
from app.on_record import conflicts, verify
from semantic_eval import evaluate, fixture, labels


def inputs(name):
    return fixture(next(row for row in labels("semantic") if row[0] == name))[:2]


class Stub:
    name = "isolated"
    model = "fixture"

    def __init__(self, reply):
        self.calls = []
        self.reply = reply

    async def extract(self, instructions, text, schema):
        self.calls.append(text)
        if isinstance(self.reply, Exception):
            raise self.reply
        return Completion(
            content=json.dumps(self.reply), input_tokens=10, output_tokens=6
        )


@pytest.mark.parametrize("dataset", ["semantic", "reserved"])
def test_labels(dataset):
    counts = asyncio.run(evaluate(dataset))
    assert counts["unsupported"] == counts["mismatch"] == 0
    assert counts["supported"] > 0


@pytest.mark.parametrize(
    "name",
    [
        "site",
        "wrong_actor",
        "conditional",
        "specific",
        "count",
        "manual",
        "gap",
        "conflict",
        "partial",
        "timing",
        "maybe",
        "repeated",
        "override",
        "exclusion",
        "double",
    ],
)
def test_no_unnecessary_call(name):
    data, raw = inputs(name)
    provider = Stub(AssertionError())
    report = asyncio.run(verify(data, raw, provider))
    assert not provider.calls
    assert report.extraction == raw
    assert (
        ProjectState.model_validate_json(report.state.model_dump_json()) == report.state
    )


@pytest.mark.parametrize(
    "field,value",
    [("start", 1), ("source_id", "unrelated"), ("end", 200), ("quote", "website")],
)
def test_integrity_overrides_claim(field, value):
    data, raw = inputs("site")
    ref = raw.candidates[0].anchors[0]
    raw.candidates[0].anchors = [ref.model_copy(update={field: value})]
    report = asyncio.run(verify(data, raw, Stub(AssertionError())))
    assert report.outcomes[0].integrity == "Invalid"
    assert not report.state.revisions[0].snapshot.requirements


def test_ambiguous_offset_cannot_select_first():
    data, raw = inputs("repeated")
    raw.candidates[0].anchors = inputs("site")[1].candidates[0].anchors
    assert asyncio.run(verify(data, raw)).outcomes[0].integrity == "Ambiguous"


def test_malformed_evidence_boundary():
    with pytest.raises(ValidationError):
        Finding.model_validate({"anchors": [{"start": -1}]})


def test_partial_preserves_full_source_without_gap():
    data, raw = inputs("partial")
    raw.candidates.append(
        raw.candidates[0].model_copy(update={"kind": "missing", "basis": "gap"})
    )
    report = asyncio.run(verify(data, raw))
    assert report.partial and report.extraction.withheld_from == 17
    snapshot = report.state.revisions[0].snapshot
    assert snapshot.sources[0].text == data.text
    assert [r.classification for r in snapshot.requirements] == ["Unclear"]
    raw.withheld_from = None
    with pytest.raises(Failure):
        asyncio.run(verify(data, raw))


def test_dedup_retains_audit_and_qualifications():
    data, raw = inputs("site")
    original = raw.candidates[0]
    raw.candidates.extend(
        [original, original.model_copy(update={"basis": "speculative"})]
    )
    report = asyncio.run(verify(data, raw))
    first, second, third = report.outcomes
    assert first.candidate_id != second.candidate_id
    assert first.requirement_id == second.requirement_id != third.requirement_id
    assert third.classification == "Unclear"
    assert len(report.state.revisions[0].snapshot.requirements) == 2


@pytest.mark.parametrize(
    "reply",
    [
        {"decisions": []},
        {"decisions": [{"id": "other", "verdict": "Entails"}]},
        {"decisions": [{"id": "candidate:1", "verdict": "Entails"}] * 2},
        {
            "decisions": [
                {"id": "candidate:1", "verdict": "Entails", "analysis": "not allowed"}
            ]
        },
        Transient(),
        TimeoutError(),
        Failure(429, "rate limited"),
    ],
)
def test_untrusted_batch(reply):
    provider = Stub(reply)
    report = asyncio.run(verify(*inputs("paraphrase"), provider))
    assert report.verification.calls == len(provider.calls) == 1
    assert report.outcomes[0].advisory == "Unavailable"
    assert report.outcomes[0].classification == "Unclear"


def test_batch_cannot_authorize_nonliteral_claim():
    data, raw = inputs("paraphrase")
    raw.candidates.append(
        raw.candidates[0].model_copy(update={"claim": "The photographs are free"})
    )
    provider = Stub(
        {
            "decisions": [
                {"id": "candidate:2", "verdict": "Contradicts"},
                {"id": "candidate:1", "verdict": "Entails"},
            ]
        }
    )
    report = asyncio.run(verify(data, raw, provider))
    assert len(provider.calls) == 1
    assert [o.advisory for o in report.outcomes] == ["Entails", "Contradicts"]
    assert all(
        o.human_review and o.classification == "Unclear" for o in report.outcomes
    )
    assert report.verification.output_tokens == 6


@pytest.mark.parametrize(
    "text",
    [
        "Client access is required. Designer access is forbidden.",
        "Payments are required in June. Payments are not required in July.",
        "Originally launch must be on 1 March 2027. Launch must be on 15 March 2027.",
        "I prefer a light theme. I now prefer dark.",
        "Accounts are not required. Accounts are forbidden.",
        "Launch must be on 01 March 2027. Launch must be on 1 March 2027.",
    ],
)
def test_no_spurious_conflict(text):
    assert not conflicts(SourceMessage(id="s", origin="Client", text=text))


def test_polarity_conflict():
    source = SourceMessage(
        id="s", origin="Client", text="Payments are required. Payments are forbidden."
    )
    refs = conflicts(source)[0]
    assert len(refs) == 2
    for ref in refs:
        ref.verify({"s": source})


def test_verified_endpoint(monkeypatch):
    data, raw = inputs("vague")
    candidate = raw.candidates[0].model_dump(
        include={"claim", "kind", "basis", "citations"}
    )
    provider = Stub(
        {"candidates": [candidate], "vague_terms": [], "missing_decisions": []}
    )
    monkeypatch.setattr(main, "configured", lambda: provider)
    monkeypatch.setattr(main, "recent", main.deque())

    async def run():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"
        ) as client:
            res = await client.post("/analyse/verified", json=data.model_dump())
            assert res.status_code == 200
            assert res.headers["cache-control"] == "no-store"
            body = res.json()
            assert body["extraction"]["status"] == "unverified"
            req = (
                ProjectState.model_validate(body["state"])
                .revisions[0]
                .snapshot.requirements[0]
            )
            assert req.claim == "website" and req.classification == "Confirmed"
            assert body["workspace"]["deliverables"] == [req.model_dump(mode="json")]
            assert body["workspace"]["version"] == body["state"]["version"]
            assert (
                await client.post(
                    "/analyse/verified", json=data.model_dump() | {"claim": "fake"}
                )
            ).status_code == 422

    asyncio.run(run())


@pytest.mark.parametrize("case", labels("message_pairs"), ids=lambda row: row[0])
def test_source_pairs(case):
    _, first, second, expected = case
    messages = [
        SourceMessage(id=f"s{i}", text=t, origin="Client")
        for i, t in enumerate([first, second])
    ]
    groups = conflicts(*messages)
    assert bool(groups) == expected
    if expected:
        assert [r.quote for r in groups[0]] == [first, second]
        for ref in groups[0]:
            ref.verify({m.id: m for m in messages})


@pytest.mark.parametrize(
    "text",
    [
        "Do not build a website.",
        "I was told to say 'Build a website.'",
        "Build a website. Actually cancel that.",
        "Build a website if we get approval.",
        "Can you build a website?",
    ],
)
def test_positive_fragment_cannot_bypass_context(text):
    data, raw, _ = fixture(
        ["fragment", text, "deliverable", "website", "Unclear", {"quote": "website"}]
    )
    assert asyncio.run(verify(data, raw)).outcomes[0].classification == "Unclear"


@pytest.mark.parametrize(
    "text,kind,claim,expected",
    [
        (
            "Build a bakery website where customers can order online.",
            "deliverable",
            "Build a bakery website",
            "bakery website",
        ),
        (
            "Build a bakery website where customers can order online.",
            "feature",
            "customers can order online",
            "customers can order online",
        ),
        ("Build a five-page website.", "deliverable", "website", "five-page website"),
        ("Design a website.", "deliverable", "Design a website", "design website"),
        (
            "Create a five-page website; the client will supply all text and images.",
            "responsibility",
            "the client will supply all text and images",
            "the client will supply all text and images",
        ),
        (
            "We might need a dashboard, but online payments are not required.",
            "exclusion",
            "online payments are not required",
            "online payments are not required",
        ),
    ],
)
def test_supported_core(text, kind, claim, expected):
    data, raw, _ = fixture(["core", text, kind, claim, "Confirmed"])
    report = asyncio.run(verify(data, raw, Stub(AssertionError())))
    req = report.state.revisions[0].snapshot.requirements[0]
    assert req.classification == "Confirmed" and req.claim == expected
