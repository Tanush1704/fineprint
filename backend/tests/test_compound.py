"""No client material. Real-message regression runs privately via Playwright."""

import asyncio
import json

import pytest

from app.analysis import AnalysisInput, Completion, Failure, analyse
from app.on_record import verify
from app.providers import provider_schema


def finding(kind, claim, quote, basis="explicit"):
    return {
        "kind": kind,
        "basis": basis,
        "claim": claim,
        "citations": [{"quote": quote, "before": "", "after": ""}],
    }


def run(text, items, atomic=True):
    class Provider:
        name = "test"
        model = "local"

        async def extract(self, instructions, text, schema):
            props = provider_schema(schema)["properties"]
            assert not atomic or props["missing_decisions"]["items"]["properties"][
                "basis"
            ]["enum"] == ["gap"]
            if "sentence_id" in schema["$defs"]["Citation"]["properties"]:
                mapping = {v: k for k, v in json.loads(text).items()}
                for item in items:
                    for i, citation in enumerate(item["citations"]):
                        item["citations"][i] = {
                            "sentence_id": mapping.get(
                                citation["quote"].removeprefix("Hello! "), "unknown"
                            )
                        }
            return Completion(
                content=json.dumps(
                    {"candidates": items, "vague_terms": [], "missing_decisions": []}
                )
            )

    data = AnalysisInput(text=text, source_id="request")
    raw = asyncio.run(analyse(data, Provider(), atomic=atomic))
    return asyncio.run(verify(data, raw))


@pytest.mark.parametrize(
    "obj,sector,actor,a,b,asset,decision",
    [
        (
            "website",
            "florist",
            "customers",
            "browse flowers",
            "order online",
            "product photos",
            "online payments",
        ),
        (
            "portal",
            "library",
            "readers",
            "search books",
            "reserve titles",
            "cover images",
            "late fees",
        ),
        (
            "app",
            "gym",
            "members",
            "view classes",
            "book sessions",
            "staff photos",
            "reminders",
        ),
        (
            "dashboard",
            "studio",
            "users",
            "view reports",
            "download files",
            "project data",
            "notifications",
        ),
    ],
)
def test_atomic_admission_and_duplicates(obj, sector, actor, a, b, asset, decision):
    first = (
        f"Hello! We need a modern {obj} for our {sector} where {actor} can {a} and {b}."
    )
    style = "We'd like it to be easy to use and ready as soon as possible."
    owner = f"We’ll provide the {asset}."
    unsure = f"We're not sure about {decision} yet."
    text = f"{first} {style} {owner} {unsure}"
    report = run(
        text,
        [
            finding("deliverable", first.split("modern ", 1)[1], first),
            finding("constraint", "easy to use", style),
            finding("ambiguity", "easy to use is subjective", style),
            finding("deadline", "as soon as possible", style),
            finding("ambiguity", "timing not defined", style),
            finding("responsibility", "provide the " + asset, owner),
            finding("missing", decision, unsure, "gap"),
            finding("ambiguity", decision, unsure),
        ],
    )
    reqs = report.state.revisions[0].snapshot.requirements
    assert len(reqs) == 8
    assert {r.claim for r in reqs if r.classification == "Confirmed"} == {
        obj,
        actor + " can " + a,
        actor + " can " + b,
        "we will provide the " + asset,
    }
    assert {r.claim for r in reqs if r.classification == "Unclear"} == {
        "modern design",
        "easy to use",
        "Launch deadline",
        decision,
    }
    w = report.workspace
    assert len(w.decisions) == w.open_decisions == 4
    assert {d.requirement_ids[0] for d in w.decisions} == {
        r.id for r in reqs if r.classification == "Unclear"
    }
    assert not w.links
    assert all(n.label not in {"Feature", "Ambiguity"} for n in w.nodes)
    for r in reqs:
        (ref,) = r.evidence
        assert ref.quote == text[ref.start : ref.end]
    assert report.outcomes[1].requirement_id == report.outcomes[2].requirement_id
    assert report.outcomes[3].requirement_id == report.outcomes[4].requirement_id
    assert any(":clause:" in r.candidate_id for r in report.outcomes)


REQUEST = "We need a website for our shop where customers can browse products and order online."


@pytest.mark.parametrize(
    "text",
    [
        REQUEST + " Actually cancel the project.",
        REQUEST + " We're unsure about ordering yet.",
        REQUEST + " We are not sure about the website.",
        REQUEST.replace("can", "cannot"),
        REQUEST.replace("can", "can optionally"),
        REQUEST.replace(" and ", " or "),
        REQUEST.replace("order online", "order online if approved"),
        REQUEST.replace("We need", "We might need"),
        REQUEST.replace("We need", "Do not build"),
        REQUEST.replace("We need", "An example is we need"),
        REQUEST.replace("order online", "order online only"),
    ],
)
def test_unparsed_context_blocks_admission(text):
    report = run(text, [finding("deliverable", "website", text)])
    assert all(r.classification != "Confirmed" for r in report.outcomes)


def test_no_added_checkout_or_speculation():
    report = run(
        REQUEST,
        [
            finding("deliverable", "website", REQUEST, "speculative"),
            finding("feature", "add a cart and checkout", REQUEST),
        ],
    )
    assert all(r.classification != "Confirmed" for r in report.outcomes)
    assert len(report.outcomes) == 2
    with pytest.raises(Failure):
        run(REQUEST, [finding("feature", "checkout", "checkout")])


def test_no_split_for_bare_fragment():
    report = run(REQUEST, [finding("deliverable", "website", "website")], atomic=False)
    assert len(report.outcomes) == 1
    assert report.outcomes[0].classification == "Confirmed"


def test_wrong_sentence_cannot_admit_a_feature():
    owner = "We will provide the images."
    report = run(REQUEST + " " + owner, [finding("feature", "order online", owner)])
    assert [a.classification for a in report.outcomes] == ["Unclear"]


def test_same_trigger_deduplicates_outside_compound_grammar():
    report = run(
        "Please deliver soon.",
        [
            finding("deadline", "ready soon", "soon"),
            finding("ambiguity", "soon has no date", "soon"),
        ],
    )
    assert len(report.state.revisions[-1].snapshot.requirements) == 1
    assert report.outcomes[0].requirement_id == report.outcomes[1].requirement_id
    assert report.workspace.open_decisions == 1


def test_empty_extraction_stays_empty():
    report = run(REQUEST, [])
    assert not report.state.revisions[0].snapshot.requirements


@pytest.mark.parametrize(
    "claim,expected",
    [
        ("We will provide staff photos", "Confirmed"),
        ("Freelancer will provide staff photos", "Unclear"),
        ("We will provide all staff photos", "Unclear"),
    ],
)
def test_ownership_article_preserves_source(claim, expected):
    quote = "We will provide the staff photos."
    report = run(REQUEST + " " + quote, [finding("responsibility", claim, quote)])
    req = report.state.revisions[-1].snapshot.requirements[0]
    assert req.classification == expected
    assert req.evidence[0].quote == quote
    if expected == "Confirmed":
        assert req.claim == "we will provide the staff photos"
