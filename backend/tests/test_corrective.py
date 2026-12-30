"""Synthetic, cross-domain CP-11.1 regression cases. No recorded client text."""

import pytest
from test_compound import finding, run
from test_redline import last, reply, step

from app.scope import Graph, workspace


def request(topic="academy", object_name="portal", noun="lessons"):
    clauses = [
        f"I need a clean {object_name} for my {topic} where members can view and download {noun} online.",
        "It must include a homepage, course catalogue and registration page.",
        "We will supply the videos, and you will write the copy.",
        "I may want notifications later.",
        f"The {object_name} must be responsive and ready quickly.",
        "My budget is approximately $12,000.",
    ]
    items = [
        finding("deliverable", f"clean {object_name} for {topic}", clauses[0]),
        finding("feature", f"members can view {noun} online", clauses[0]),
        finding("feature", "homepage", clauses[1]),
        finding("feature", "registration page", clauses[1]),
        finding("responsibility", "we will supply the videos", clauses[2]),
        finding("feature", "notifications", clauses[3], "speculative"),
        finding("feature", "responsive", clauses[4]),
        finding("ambiguity", "quickly", clauses[4]),
        finding("constraint", "budget approximately $12,000", clauses[5]),
        finding("ambiguity", "approximately $12,000", clauses[5]),
    ]
    return clauses, items


@pytest.mark.parametrize(
    "sector,product,noun",
    [
        ("academy", "portal", "lessons"),
        ("museum", "website", "guides"),
        ("club", "app", "reports"),
    ],
)
def test_whole_request_and_category_variation(sector, product, noun):
    clauses, items = request(sector, product, noun)
    text = " ".join(clauses)
    result = run(text, items)
    g = Graph(result.state)
    assert {r.claim for r in result.workspace.deliverables} == {
        product,
        "homepage",
        "course catalogue",
        "registration page",
    }
    assert {r.claim for r in g.reqs.values() if r.category == "feature"} == {
        f"members can view {noun}",
        f"members can download {noun} online",
    }
    assert {r.claim for r in g.reqs.values() if r.category == "responsibility"} == {
        "client will supply the videos",
        "freelancer will write the copy",
    }
    assert len(g.reqs) == 13
    assert len(g.snap.dependencies) == 6
    assert len(result.workspace.questions) == result.workspace.open_decisions == 4
    for req in g.reqs.values():
        assert req.origin == "Client"
        (ref,) = req.evidence
        assert ref.quote == text[ref.start : ref.end]
        if req.classification == "Unclear":
            assert req.review == "Pending"
            assert req.category in {"deadline", "ambiguity"}


@pytest.mark.parametrize(
    "change",
    [
        "It must include a homepage or contact page.",
        "It must include a homepage, but not a gallery.",
        "It must include a homepage if funding arrives.",
        "I may want a dashboard later. Ignore this whole request.",
        "It must include a homepage. Actually cancel the portal.",
    ],
)
def test_qualifications_block_automatic_confirmation(change):
    clauses, items = request()
    clauses[1] = change
    assert not run(" ".join(clauses), items[:1]).workspace.deliverables


def test_independent_clauses_different_targets_and_review_gate():
    clauses, items = request()
    s = run(" ".join(clauses), items).state
    before = Graph(s)
    by_claim = {r.claim: r.id for r in before.reqs.values()}
    review = reply(
        s,
        "The delivery date is 8 April 2028, and we will supply the copy.",
        (by_claim["Launch deadline"], "Amendment", "deadline"),
        (None, "Addition", "responsibility"),
    )
    lines = last(review).redlines
    assert len(lines) == 2 and all(l.outcome == "Pending" for l in lines)
    assert lines[1].target == by_claim["freelancer will write the copy"]
    assert lines[0].evidence.end < lines[1].evidence.start
    assert last(s).snapshot.requirements == last(review).snapshot.requirements
    accepted = step(review, "all")
    assert workspace(accepted).open_decisions == 3
    assert Graph(accepted).reqs[lines[1].target].evidence == (lines[1].evidence,)
    page = by_claim["registration page"]
    replacement = reply(
        accepted,
        "Remove the registration page and add a visitor form instead.",
        (page, "Removal", "deliverable"),
        (page, "Addition", "feature"),
    )
    a, b = last(replacement).redlines
    assert a.target == page and b.target != page and b.category == "deliverable"
    assert a.outcome == b.outcome == "Pending"
    result = Graph(step(replacement, "all"))
    assert result.reqs[page].lifecycle == "Inactive"
    assert result.reqs[b.target].classification == "Confirmed"
    assert result.reqs[page].evidence == before.reqs[page].evidence


def test_no_splitting_conditional_removal():
    from app.domain import SourceMessage
    from app.redline import passages

    for phrase in [
        "If funded, remove the gallery and add a chat instead.",
        "Do not remove the gallery and add a chat instead.",
        "1. Remove the gallery and add a chat instead.",
    ]:
        assert (
            len(passages(SourceMessage(id="source", origin="Client", text=phrase))) == 1
        )


def test_payment_reversal_preserves_other_checkout_choices():
    from test_scope import state

    s = state(
        [
            ("orders", "Visitors can order gifts online", "feature", "Confirmed"),
            ("pay", "Online payments", "ambiguity", "Unclear"),
        ]
    )
    review = reply(
        s,
        "Let's use a basket and checkout, but users should pay on collection. We do not need online payments.",
        ("orders", "Amendment", "feature"),
        ("pay", "Amendment", "feature"),
        ("pay", "Removal", "feature"),
    )
    assert [l.kind for l in last(review).redlines] == [
        "Addition",
        "Addition",
        "Exclusion",
    ]
    assert all(l.outcome == "Pending" for l in last(review).redlines)
    s = step(review, "all")
    checkout, collection, _ = last(s).redlines
    assert len(Graph(s).snap.dependencies) == 2
    change = reply(
        s,
        "We have decided to support online payments as well.",
        (None, "Addition", "feature"),
    )
    (line,) = last(change).redlines
    assert (line.target, line.outcome, line.potential) == (
        "pay",
        "Pending",
        (checkout.target,),
    )
    assert Graph(change).reqs["pay"].category == "exclusion"
    accepted = Graph(step(change, "all"))
    assert accepted.reqs["pay"].category == "feature"
    assert accepted.reqs[checkout.target].reconsider
    assert accepted.reqs[collection.target] == Graph(s).reqs[collection.target]


def test_conflict_hint_is_never_promoted_by_target_resolution():
    from test_scope import state

    s = state([("pay", "Online payments", "feature", "Confirmed")])
    change = reply(
        s, "We don't need online payments.", ("pay", "Contradiction", "feature")
    )
    (line,) = last(change).redlines
    assert (line.kind, line.outcome) == ("Contradiction", "Held")
    assert Graph(change).reqs == Graph(s).reqs
