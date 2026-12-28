"""All project data here is synthetic."""

import json
from copy import deepcopy
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.domain import Evidence, ProjectState, Revision, Snapshot
from contracts import TARGET, generate

SHARED = Path(__file__).resolve().parents[2] / "shared"
DATA = (SHARED / "synthetic-project.json").read_text()


@pytest.fixture
def graph():
    return json.loads(DATA)["revisions"][0]["snapshot"]


def test_contract():
    assert TARGET.read_text() == generate()
    state = ProjectState.model_validate_json(DATA)
    assert json.loads(state.model_dump_json()) == json.loads(DATA)
    assert ProjectState.model_validate_json(state.model_dump_json()) == state
    snapshot = state.revisions[0].snapshot
    site, style, date, orders = snapshot.requirements
    assert site.classification == "Confirmed" and site.evidence
    assert style.classification == "Unclear" and style.evidence
    assert date.classification == "Missing" and not date.evidence
    assert snapshot.dependencies[0].prerequisite_id == site.id
    assert orders.classification == "Conflict"
    assert [e.quote for e in orders.evidence] == ["Orders", "No orders"]
    assert all(
        a.origin == "AI" and a.lifecycle == "Proposed" for a in snapshot.alternatives
    )
    with pytest.raises(ValidationError):
        snapshot.sources[0].text = "edited"


@pytest.mark.parametrize(
    "case", json.loads((SHARED / "synthetic-spans.json").read_text())
)
def test_spans(graph, case):
    sources = {s.id: s for s in Snapshot.model_validate(graph).sources}
    if case["valid"]:
        Evidence.model_validate(case["ref"]).verify(sources)
    else:
        with pytest.raises(ValueError):
            Evidence.model_validate(case["ref"]).verify(sources)


@pytest.mark.parametrize(
    "index,patch",
    [
        (0, {"evidence": []}),
        (0, {"review": "Pending"}),
        (0, {"origin": "AI"}),
        (0, {"origin": "Freelancer"}),
        (0, {"lifecycle": "Proposed"}),
        (1, {"parent_id": "style"}),
        (1, {"evidence": []}),
        (1, {"review": "Rejected"}),
        (0, {"parent_id": "style"}),
        (1, {"parent_id": "unknown"}),
        (2, {"id": "site"}),
        (3, {"evidence": []}),
        (1, {"classification": "Missing"}),
    ],
)
def test_invalid_requirement(graph, index, patch):
    graph["requirements"][index].update(patch)
    with pytest.raises(ValidationError):
        Snapshot.model_validate(graph)


@pytest.mark.parametrize(
    "source,target",
    [("site", "date"), ("date", "date"), ("bad", "style"), ("date", "site")],
)
def test_invalid_dependencies(graph, source, target):
    graph["dependencies"].append({"requirement_id": source, "prerequisite_id": target})
    with pytest.raises(ValidationError):
        Snapshot.model_validate(graph)


def test_exclusive_and_compatible(graph):
    original = Snapshot.model_validate(graph)
    first, second = graph["alternatives"]
    first.update(origin="Client", lifecycle="Active")
    selected = Snapshot.model_validate(graph)
    assert selected.requirements == original.requirements
    assert selected.alternatives[1] == original.alternatives[1]
    second.update(origin="Client", lifecycle="Active")
    with pytest.raises(ValidationError):
        Snapshot.model_validate(graph)
    graph["groups"][0]["mode"] = "Compatible"
    assert all(
        a.lifecycle == "Active" for a in Snapshot.model_validate(graph).alternatives
    )


@pytest.mark.parametrize(
    "collection,patch",
    [
        ("alternatives", {"lifecycle": "Active"}),
        ("alternatives", {"member_ids": ["bad"]}),
        ("questions", {"group_id": "bad"}),
        ("groups", {"requirement_id": "bad"}),
        ("sources", {"origin": "Freelancer"}),
        ("sources", {"text": "altered"}),
    ],
)
def test_invalid_entities(graph, collection, patch):
    graph[collection][0].update(patch)
    with pytest.raises(ValidationError):
        Snapshot.model_validate(graph)


def next_revision(state):
    data = state.revisions[-1].model_dump(mode="json")
    data["version"] += 1
    data["event"].update(
        id="e2", kind="Deactivate", base_version=1, affected_ids=["site"]
    )
    data["snapshot"]["requirements"][0]["lifecycle"] = "Inactive"
    return data


def test_history():
    old = ProjectState.model_validate_json(DATA)
    revision = Revision.model_validate(next_revision(old))
    updated = old.append(revision)
    before, after = (r.snapshot.requirements for r in updated.revisions)
    assert before[0].lifecycle == "Active" and after[0].lifecycle == "Inactive"
    assert before[0].evidence == after[0].evidence
    assert after[0].classification == "Confirmed"
    assert before[1:] == after[1:]
    assert old.version == 1
    with pytest.raises(ValueError, match="Stale"):
        updated.append(revision)
    assert ProjectState.model_validate_json(updated.model_dump_json()) == updated


def test_rewrite_source_even_outside_quote():
    old = ProjectState.model_validate_json(DATA)
    data = next_revision(old)
    data["snapshot"]["sources"][0]["text"] += "!"
    data["event"]["affected_ids"].append("s1")
    with pytest.raises(ValidationError, match="Source changed"):
        old.append(Revision.model_validate(data))


def test_proposal(graph):
    candidate = deepcopy(graph["requirements"][1])
    candidate.update(
        lifecycle="Proposed", origin="Freelancer", claim="New style", evidence=[]
    )
    proposal = {
        "id": "c",
        "base_version": 0,
        "action": "Replace",
        "target_id": "style",
        "candidate": candidate,
    }
    graph["changes"].append(proposal)
    assert Snapshot.model_validate(graph).requirements[1].claim == "Modern"
    candidate["parent_id"] = "style"
    with pytest.raises(ValidationError):
        Snapshot.model_validate(graph)


@pytest.mark.parametrize(
    "patch", [{"schema_version": "2"}, {"version": 2}, {"version": True}, {"extra": 0}]
)
def test_wire_format(patch):
    with pytest.raises(ValidationError):
        ProjectState.model_validate(json.loads(DATA) | patch)


def test_pending_change_survives_but_cannot_be_applied_after_another_revision():
    data = json.loads(DATA)
    first = data["revisions"][0]
    first["snapshot"]["changes"].append(
        {
            "id": "c",
            "base_version": 0,
            "action": "Remove",
            "target_id": "date",
            "candidate": None,
        }
    )
    first["event"].update(kind="Propose", change_id="c")
    original = ProjectState.model_validate(data)
    updated = original.append(Revision.model_validate(next_revision(original)))
    review = updated.revisions[-1].model_dump(mode="json")
    review["version"] = 3
    review["event"].update(
        id="e3",
        base_version=2,
        kind="Approve",
        change_id="c",
        affected_ids=["c", "date"],
    )
    review["snapshot"]["changes"] = []
    with pytest.raises(ValueError, match="Stale approval"):
        updated.append(Revision.model_validate(review))
    review["event"]["kind"] = "Reject"
    assert updated.append(Revision.model_validate(review)).version == 3


def test_label_and_hierarchy_edits_keep_identity():
    original = ProjectState.model_validate_json(DATA)
    data = next_revision(original)
    data["event"].update(kind="Clarify", affected_ids=["style", "site"])
    data["snapshot"]["requirements"][1].update(claim="Modern style", parent_id=None)
    revised = original.append(Revision.model_validate(data))
    assert revised.revisions[-1].snapshot.requirements[1].id == "style"
    assert original.revisions[0].snapshot.requirements[1].parent_id == "site"


def test_lazy_group_and_changed_question_version(graph):
    graph["alternatives"] = []
    assert not Snapshot.model_validate(graph).alternatives
    original = ProjectState.model_validate_json(DATA)
    data = next_revision(original)
    data["snapshot"]["questions"][0]["text"] = "Which design?"
    data["event"]["affected_ids"].append("q")
    with pytest.raises(ValueError, match="Question edit"):
        original.append(Revision.model_validate(data))
