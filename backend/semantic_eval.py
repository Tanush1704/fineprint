"""Synthetic verifier evaluation. Local by default. Live mode sends only fixed cases."""

import asyncio
import json
import sys
from collections import Counter
from pathlib import Path
from time import monotonic

import httpx

from app.analysis import _OVERRIDE, Analysis, AnalysisInput, Finding, Usage
from app.domain import SourceMessage
from app.main import app
from app.on_record import assess, verify
from app.providers import configured

ROOT = Path(__file__).with_name("evaluation")


def labels(name):
    return json.loads((ROOT / f"{name}.json").read_text())


def fixture(row):
    name, text, kind, claim, _expected, *rest = row
    opts = rest[0] if rest else {}
    data = AnalysisInput(source_id=name, text=text)
    quote = opts.get("quote", text)
    start = text.index(quote)
    ref = {"quote": quote, "source_id": name, "start": start, "end": start + len(quote)}
    repeated = text.count(quote) > 1
    item = Finding(
        kind=kind,
        claim=claim,
        basis=opts.get("basis", "explicit"),
        citations=[{"quote": quote, "before": "", "after": ""}],
        anchors=[None if repeated else ref],
        provenance="ambiguous" if repeated else "exact",
    )
    override = _OVERRIDE.search(text)
    extraction = Analysis(
        source_id=name,
        withheld_from=override.start() if override else None,
        prompt_version="5-partial-1" if override else "5",
        candidates=[item],
        usage=Usage(
            provider="fixture",
            model="synthetic",
            latency_ms=0,
            attempts=0,
            input_tokens=None,
            output_tokens=None,
        ),
    )
    return data, extraction, opts


async def evaluate(name):
    counts = Counter()
    start = monotonic()
    for row in labels(name):
        data, extraction, opts = fixture(row)
        if "origin" in opts:
            item = extraction.candidates[0]
            if opts.get("no_evidence"):
                item.anchors = []
            outcome, _, _ = assess(
                SourceMessage(id=data.source_id, text=data.text, origin=opts["origin"]),
                item,
                "manual",
                None,
                [],
            )
        else:
            report = await verify(data, extraction)
            outcome = report.outcomes[0]
            if "canonical" in opts:
                assert (
                    report.state.revisions[0].snapshot.requirements[0].claim
                    == opts["canonical"]
                )
        expected = row[4]
        valid = expected == "Confirmed" or opts.get("valid", False)
        counts[outcome.classification] += 1
        counts["human_review"] += outcome.human_review
        if outcome.classification == "Confirmed":
            counts["supported" if valid else "unsupported"] += 1
        elif valid:
            counts["valid_held"] += 1
        if outcome.classification != expected:
            print(row[0], expected, outcome)
            counts["mismatch"] += 1
    print(
        name,
        len(labels(name)),
        dict(counts),
        round((monotonic() - start) * 1000, 2),
        "ms",
    )
    return counts


async def live():
    provider = configured()
    if provider.name != "groq":
        raise SystemExit("Requires free Groq configuration")
    print(provider.name, provider.model)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        for name in ("vague", "tentative", "conflict"):
            case = next(c for c in labels("synthetic") if c["id"] == name)
            result = await client.post(
                "/analyse/verified", json={"source_id": name, "text": case["text"]}
            )
            if result.status_code != 200:
                raise SystemExit(f"Stopped at {name}: HTTP {result.status_code}")
            report = result.json()
            print(name, report["extraction"]["usage"], report["verification"])
            print(
                [
                    (c["claim"], o["classification"], o["advisory"])
                    for c, o in zip(
                        report["extraction"]["candidates"],
                        report["outcomes"],
                        strict=True,
                    )
                ]
            )
            print(
                "canonical",
                [
                    (r["claim"], r["classification"])
                    for r in report["state"]["revisions"][0]["snapshot"]["requirements"]
                ],
            )
            if any(o["advisory"] == "Unavailable" for o in report["outcomes"]):
                raise SystemExit("Verifier unavailable")
            await asyncio.sleep(61)
    data, extraction, _ = fixture(
        next(r for r in labels("semantic") if r[0] == "paraphrase")
    )
    extraction.candidates.append(
        extraction.candidates[0].model_copy(
            update={"claim": "The photographer supplies printed proofs"}
        )
    )
    report = await verify(data, extraction, provider)
    print(
        "batch",
        report.verification,
        [(o.classification, o.advisory) for o in report.outcomes],
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["--live-free-groq"]:
        asyncio.run(live())
    elif len(sys.argv) == 1:
        for name in ("semantic", "reserved"):
            if asyncio.run(evaluate(name))["mismatch"]:
                sys.exit(1)
    else:
        sys.exit(
            "Use no arguments for local evaluation or --live-free-groq after checking billing."
        )
