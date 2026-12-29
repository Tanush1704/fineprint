"""Synthetic project scenarios for the CP-04 graph and clarification policy."""

import asyncio
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.domain import (
    Alternative,
    DecisionGroup,
    Dependency,
    Evidence,
    Project,
    ProjectState,
    Question,
    Requirement,
    Revision,
    RevisionEvent,
    Snapshot,
    SourceMessage,
)
from app.on_record import verify
from app.scope import Workspace, change_branch, ripple, workspace
from semantic_eval import fixture, labels


def state(
    rows,
    *,
    links=(),
    options=(),
    prompts=(),
    mode="Exclusive",
    title="Synthetic design project",
):
    requirements = []
    sources = []
    for rid, claim, category, classification, *parent in rows:
        refs = []
        if classification != "Missing":
            for phrase in (
                [claim, "Not " + claim] if classification == "Conflict" else [claim]
            ):
                sid = f"message-{len(sources)}"
                sources.append(SourceMessage(id=sid, origin="Client", text=phrase))
                refs.append(
                    Evidence(source_id=sid, quote=phrase, start=0, end=len(phrase))
                )
        requirements.append(
            Requirement(
                id=rid,
                claim=claim,
                category=category,
                classification=classification,
                lifecycle="Active",
                origin="Client",
                review="Approved" if classification == "Confirmed" else "Pending",
                evidence=tuple(refs),
                parent_id=parent[0] if parent else None,
            )
        )
    groups = [
        DecisionGroup(id="group-" + rid, requirement_id=rid, mode=mode)
        for rid in dict.fromkeys([r[0] for r in prompts] + [o[0] for o in options])
    ]
    snap = Snapshot(
        sources=sources,
        requirements=requirements,
        dependencies=[
            Dependency(prerequisite_id=x, requirement_id=y) for x, y in links
        ],
        groups=groups,
        alternatives=[
            Alternative(
                id=oid,
                group_id="group-" + rid,
                label=oid,
                impact="Synthetic conditional impact",
                lifecycle=status,
                origin="Client" if status == "Active" else "AI",
                member_ids=members,
            )
            for rid, oid, status, members in options
        ],
        questions=[
            Question(id=f"q{i}", group_id="group-" + rid, text=text, version=1)
            for i, (rid, text) in enumerate(prompts)
        ],
        changes=[],
    )
    event = RevisionEvent(
        id="initial-event",
        kind="Add",
        base_version=0,
        affected_ids=[rows[0][0]],
        change_id=None,
        reason="Synthetic test",
    )
    return ProjectState(
        schema_version="1",
        project=Project(id="root", title=title),
        version=1,
        revisions=[Revision(version=1, event=event, snapshot=snap)],
    )


def orders(mode="Exclusive", chosen=None):
    return state(
        [
            (
                "method",
                "Ordering method" if not chosen else chosen,
                "feature",
                "Unclear" if not chosen else "Confirmed",
            ),
            ("provider", "Payment provider", "feature", "Missing"),
            ("refund", "Refund policy", "constraint", "Missing"),
            ("phone", "Contact number", "responsibility", "Missing"),
            ("date", "Launch date", "deadline", "Missing"),
            ("logo", "Create a logo", "deliverable", "Confirmed"),
        ],
        options=[
            (
                "method",
                oid,
                "Active" if oid == chosen else "Inactive" if chosen else "Proposed",
                members,
            )
            for oid, members in [
                ("Messaging", ["phone"]),
                ("Checkout", ["provider", "refund"]),
                ("Other", []),
            ]
        ],
        prompts=[
            ("method", "How should customers place orders?"),
            ("provider", "Which payment provider should we use?"),
            ("refund", "What is your refund policy?"),
            ("phone", "Which number should customers use?"),
            ("date", "When should the shop launch?"),
        ],
        mode=mode,
        title="Synthetic print shop",
    )


def node(view, identity):
    return next(n for n in view.nodes if n.id == identity)


def test_simple_project_no_filler():
    data, raw, _ = fixture(next(row for row in labels("semantic") if row[0] == "site"))
    result = asyncio.run(verify(data, raw))
    view = result.workspace
    assert view == workspace(result.state)
    assert len(view.nodes) == 2 and len(view.deliverables) == 1
    assert not view.questions and view.next_question is None and not view.message
    assert view.deliverables[0].claim == "five-page website"
    assert Workspace.model_validate_json(view.model_dump_json()) == view


def test_ordering_priorities_and_lazy_members():
    view = workspace(orders())
    assert [q.id for q in view.questions] == ["q0", "q4"]
    question = view.next_question
    assert question.downstream_ids == ("phone", "provider", "refund")
    assert (
        question.score
        == 3 * question.scope
        + 2 * question.dependency
        + 2 * question.deadline
        + question.rework
        == 12
    )
    assert question.motivating_ids == ("method",)
    assert view.open_decisions == 2
    assert "payment" not in view.message.lower()
    assert (
        node(view, "Other").expansion == "Unexpanded"
        and not node(view, "Other").child_ids
    )
    assert node(view, "Checkout").expansion == "Expanded"
    assert node(view, "provider").parent_id == "Checkout"
    assert not node(view, "provider").available
    assert view == workspace(orders())
    assert workspace(orders(), ("q4",)).next_question.id == "q4"


def test_exclusive_preference_is_not_confirmation():
    original = orders()
    picked = change_branch(original, 1, "Messaging", "select")
    assert original.version == 1 and picked.version == 2
    view = workspace(picked)
    assert node(view, "Messaging").option.preferred
    assert node(view, "Messaging").option.lifecycle == "Proposed"
    assert node(view, "Checkout").option.lifecycle == "Inactive"
    assert node(view, "method").requirement.classification == "Unclear"
    assert node(view, "phone").requirement.classification == "Missing"
    assert {q.id for q in view.questions} == {"q0", "q4"}
    assert view.deliverables == workspace(original).deliverables
    again = change_branch(picked, 2, "Checkout", "reconsider")
    switched = change_branch(again, 3, "Checkout", "select")
    assert node(workspace(switched), "Messaging").option.lifecycle == "Inactive"
    assert switched.revisions[0] == original.revisions[0]
    assert ProjectState.model_validate_json(switched.model_dump_json()) == switched


def test_compatible_choices_and_independent_siblings():
    first = change_branch(orders("Compatible"), 1, "Messaging", "select")
    second = change_branch(first, 2, "Checkout", "select")
    assert [a.preferred for a in second.revisions[-1].snapshot.alternatives] == [
        True,
        True,
        False,
    ]
    assert node(workspace(second), "Other").option.lifecycle == "Proposed"
    assert (
        first.revisions[0].snapshot.requirements
        == second.revisions[-1].snapshot.requirements
    )


@pytest.mark.parametrize(
    "selected,expected", [("Messaging", {"q3", "q4"}), ("Checkout", {"q1", "q2", "q4"})]
)
def test_client_resolved_branch(selected, expected):
    s = orders(chosen=selected)
    view = workspace(s)
    assert {q.id for q in view.questions} == expected
    assert view.open_decisions == len(expected)
    assert "place orders" not in view.message
    with pytest.raises(ValueError):
        change_branch(s, 1, selected, "deactivate")


def test_diamond_impact_and_history():
    s = state(
        [
            ("format", "Print format", "scope", "Confirmed"),
            ("art", "Illustrations", "deliverable", "Confirmed"),
            ("proof", "Proof type", "feature", "Confirmed"),
            ("run", "Print run", "deadline", "Missing"),
            ("copy", "Manuscript", "deliverable", "Confirmed"),
            ("child", "Colour", "design", "Unclear", "format"),
        ],
        links=[
            ("format", "art"),
            ("format", "proof"),
            ("art", "run"),
            ("proof", "run"),
        ],
    )
    hit = ripple(s, "format")
    assert {e.id for e in hit.direct} == {"art", "proof", "child"}
    assert hit.direct[0].certainty == "Possible"
    assert len(hit.indirect) == 1 and hit.indirect[0].id == "run"
    assert {edge.source for edge in hit.indirect[0].via} == {"art", "proof"}
    assert hit.indirect[0].certainty == "Dependency"
    assert hit.unaffected == ("copy",)
    assert set(hit.irrelevant_questions) == {"ask:run", "ask:child"}
    off = change_branch(s, 1, "format", "deactivate")
    assert not workspace(off).questions
    assert not node(workspace(off), "child").available
    assert workspace(off).deliverables == workspace(s).deliverables
    assert (
        node(workspace(off), "format").requirement.evidence
        == node(workspace(s), "format").requirement.evidence
    )
    restored = change_branch(off, 2, "format", "activate")
    assert restored.revisions[-1].snapshot == s.revisions[0].snapshot
    assert set(hit.reconsider) == {"art", "proof", "run", "child"}


def test_ripple_conditional_paths_preserve_alternatives():
    s = orders(chosen="Messaging")
    hit = ripple(s, "method")
    assert set(hit.reconsider_options) == {"Checkout", "Other"}
    assert hit.irrelevant_questions == ("q3",)
    assert {e.via[0].option_id for e in hit.direct} == {"Checkout", "Messaging"}
    assert all(e.certainty == "Possible" for e in hit.direct)
    assert set(hit.unaffected) == {"logo", "date"}


def test_exclusions_duplicate_questions_and_conflict():
    s = state(
        [
            ("exclude", "Without accounts or a database", "exclusion", "Confirmed"),
            ("accounts", "Accounts", "feature", "Missing"),
            ("database", "Database", "feature", "Missing"),
            ("a", "Address", "scope", "Missing"),
            ("b", "Location", "scope", "Missing"),
            ("format", "Print only", "feature", "Conflict"),
        ],
        prompts=[("a", "Where should we ship?"), ("b", " WHERE should we ship ?")],
    )
    view = workspace(s)
    assert len(view.exclusions) == 1 and view.open_decisions == 2
    assert view.message.lower().count("where should") == 1
    assert (
        "database" not in view.message.lower()
        and "accounts" not in view.message.lower()
    )
    assert node(view, "format").requirement.classification == "Conflict"
    assert len(node(view, "format").requirement.evidence) == 2
    assert next(q for q in view.questions if q.id == "q0").motivating_ids == ("a", "b")


def test_hierarchy_no_duplicates_and_bounded_message():
    s = state(
        [(f"x{i}", f"Poster size {i}", "design", "Missing") for i in range(5)]
        + [("logo", "Logo", "deliverable", "Confirmed")]
    )
    view = workspace(s)
    assert len(view.questions) == 5 and view.message.count("\n") == 3
    assert len([n for n in view.nodes if n.kind == "Category"]) == 1
    assert len({n.id for n in view.nodes}) == len(view.nodes)
    assert [n.id for n in view.nodes if n.parent_id is None] == [view.root_id]
    for n in view.nodes:
        for cid in n.child_ids:
            assert node(view, cid).parent_id == n.id
    assert {n.requirement for n in view.nodes if n.requirement} == set(
        s.revisions[-1].snapshot.requirements
    )


@pytest.mark.parametrize(
    "target,action,base",
    [
        ("missing", "activate", 1),
        ("logo", "select", 1),
        ("Messaging", "activate", 1),
        ("method", "activate", 1),
        ("Checkout", "select", 0),
        ("method", "deactivate", True),
    ],
)
def test_invalid_transitions(target, action, base):
    with pytest.raises(ValueError):
        change_branch(orders(), base, target, action)


def test_invalid_conditions_and_stale_revision():
    s = orders()
    with pytest.raises(ValueError):
        change_branch(
            change_branch(s, 1, "method", "deactivate"), 1, "logo", "deactivate"
        )
    with pytest.raises(ValueError):
        workspace(s, ("unknown",))
    with pytest.raises(ValueError):
        ripple(s, "missing")
    with pytest.raises(ValidationError):
        state(
            [
                ("a", "Campaign", "scope", "Unclear"),
                ("b", "Publication", "scope", "Missing"),
            ],
            links=[("b", "a")],
            options=[("a", "online", "Proposed", ["b"])],
        )
    with pytest.raises(ValidationError):
        state(
            [("a", "Format", "scope", "Missing")],
            options=[("a", "web", "Proposed", ["a"])],
        )


def test_shared_fixture_projection_and_partial_suppression():
    data = (
        Path(__file__).resolve().parents[2] / "shared/synthetic-project.json"
    ).read_text()
    current = ProjectState.model_validate_json(data)
    view = workspace(current)
    assert view.project == current.project and view.version == current.version
    assert node(view, "site").requirement == view.deliverables[0]
    assert node(view, "orders").requirement.classification == "Conflict"
    data, raw, _ = fixture(
        next(row for row in labels("semantic") if row[0] == "partial")
    )
    partial = asyncio.run(verify(data, raw)).workspace
    assert partial.partial and not partial.questions and not partial.message


def test_per_answer_impact_and_shared_members():
    s = state(
        [
            ("channel", "Release channel", "feature", "Unclear"),
            ("shared", "Release date", "deadline", "Missing"),
            ("store", "Store assets", "design", "Missing"),
            ("web", "Site address", "scope", "Missing"),
        ],
        options=[
            ("channel", "Native", "Proposed", ["shared", "store"]),
            ("channel", "Browser", "Proposed", ["shared", "web"]),
        ],
    )
    question = workspace(s).next_question
    assert question.downstream_ids == ("shared", "store", "web")
    assert question.choices[0].relevant_ids == ("shared", "store")
    assert question.choices[0].pruned_ids == ("web",)
    assert question.choices[1].pruned_ids == ("store",)
    assert len([n for n in workspace(s).nodes if n.id == "shared"]) == 1
    assert all(
        not c.pruned_ids for c in workspace(orders("Compatible")).next_question.choices
    )


def test_logical_prerequisite_is_independent_of_visual_position():
    s = state(
        [
            ("size", "Print size", "design", "Missing"),
            ("colour", "Cover colour", "design", "Missing", "size"),
            ("cost", "Print budget", "constraint", "Missing"),
        ],
        links=[("size", "cost")],
    )
    view = workspace(s)
    assert view.next_question.motivating_ids == ("size",)
    assert view.next_question.downstream_ids == ("cost",)
    assert {q.id for q in view.questions} == {"ask:size", "ask:colour"}
    assert view.open_decisions == 3


def test_empty_group_and_explored_leaf_round_trip():
    s = state(
        [("topic", "Podcast topic", "scope", "Missing")],
        prompts=[("topic", "What should the episode cover?")],
    )
    assert node(workspace(s), "topic").expansion == "Unexpanded"
    data = orders().model_dump(mode="json")
    data["revisions"][0]["snapshot"]["alternatives"][2]["expanded"] = True
    assert (
        node(workspace(ProjectState.model_validate(data)), "Other").expansion
        == "Expanded"
    )


def test_confirmed_scope_and_inactive_questions_never_reopen():
    s = state(
        [
            ("topic", "Episode topic", "scope", "Confirmed"),
            ("duplicate", "Episode topic", "scope", "Unclear"),
            ("venue", "Studio location", "scope", "Missing"),
        ],
        prompts=[("topic", "What should we cover?"), ("duplicate", "Which topic?")],
    )
    assert [q.id for q in workspace(s).questions] == ["ask:venue"]
    off = change_branch(s, 1, "venue", "deactivate")
    assert not workspace(off).message


def test_active_branch_requires_evidence_backed_owner():
    s = state(
        [
            ("format", "Event format", "scope", "Missing"),
            ("venue", "Venue", "scope", "Missing"),
        ],
        options=[("format", "In person", "Active", ["venue"])],
    )
    assert [q.motivating_ids for q in workspace(s).questions] == [("format",)]


def test_proposed_branch_with_evidence_is_preserved():
    s = orders()
    old = s.revisions[-1].snapshot
    data = s.model_dump(mode="json")
    candidate = data["revisions"][0]["snapshot"]["requirements"][0]
    candidate["lifecycle"] = "Proposed"
    s = ProjectState.model_validate(data)
    off = change_branch(s, 1, "method", "deactivate")
    assert not node(workspace(off), "Checkout").available
    with pytest.raises(ValueError):
        change_branch(off, 2, "Checkout", "select")
    restored = change_branch(off, 2, "method", "activate")
    assert node(workspace(restored), "method").requirement.lifecycle == "Proposed"
    assert (
        node(workspace(restored), "method").requirement.evidence
        == old.requirements[0].evidence
    )


def test_tie_break_prefers_more_downstream_decisions():
    s = state(
        [("a", "Location", "scope", "Missing"), ("b", "Format", "scope", "Missing")]
        + [(str(i), f"Production choice {i}", "design", "Missing") for i in range(5)],
        links=[("a", "0"), ("a", "1"), ("b", "2"), ("b", "3"), ("b", "4")],
    )
    first, second = workspace(s).questions
    assert first.score == second.score and first.id == "ask:b"


def test_excluded_dependencies_do_not_inflate_score():
    s = state(
        [
            ("event", "Event format", "scope", "Missing"),
            ("no", "Payments are not required", "exclusion", "Confirmed"),
            ("provider", "Payment provider", "feature", "Missing"),
        ],
        links=[("no", "provider"), ("event", "provider")],
    )
    view = workspace(s)
    assert view.open_decisions == 1
    assert view.next_question.dependency == 0 and not view.next_question.downstream_ids


def test_shared_question_counts_once_in_priority():
    s = state(
        [
            ("book", "Publication format", "scope", "Missing"),
            ("a", "Book cover", "design", "Unclear"),
            ("b", "Poster art", "design", "Unclear"),
        ],
        links=[("book", "a"), ("book", "b")],
        prompts=[("a", "Which artwork?"), ("b", "Which artwork?")],
    )
    view = workspace(s)
    assert len(view.questions) == 1 and view.open_decisions == 2
    assert view.next_question.dependent_decisions == view.next_question.dependency == 1
    assert view.next_question.downstream_ids == ("a", "b")


def test_contextual_prompts_on_record():
    data, raw, _ = fixture(next(row for row in labels("semantic") if row[0] == "vague"))
    original = raw.candidates[0]
    for word in ("modern", "quickly", "modern design"):
        raw.candidates.append(
            original.model_copy(update={"kind": "ambiguity", "claim": word})
        )
    result = asyncio.run(verify(data, raw))
    assert result.workspace.next_question.deadline == 2
    assert len(result.workspace.questions) == 2
    assert result.workspace.message.count("design") == 1
    assert len(result.workspace.deliverables) == 1
    assert result.workspace.deliverables[0].claim == "website"


def test_stable_serialization_for_typescript():
    import json

    shared = Path(__file__).resolve().parents[2] / "shared"
    original = ProjectState.model_validate_json(
        (shared / "synthetic-project.json").read_text()
    )
    expected = json.loads((shared / "synthetic-workspace.json").read_text())
    assert workspace(original).model_dump(mode="json") == expected["workspace"]
    assert ripple(original, "site").model_dump(mode="json") == expected["ripple"]
