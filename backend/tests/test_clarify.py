"""Synthetic conversations with literal evidence and no live requests."""

import pytest
from test_compound import finding, run
from test_redline import step
from test_scope import state
from test_split import Stub

from app.analysis import Failure
from app.scope import Graph, workspace


def project():
    return state(
        [
            ("look", "Modern design", "ambiguity", "Unclear"),
            ("cost", "Budget around ₹12,000", "ambiguity", "Unclear"),
            ("access", "Accessible", "constraint", "Confirmed"),
        ]
    )


def context(s, rid):
    q = next(q for q in workspace(s).questions if q.motivating_ids == (rid,))
    return {"id": q.id, "requirement_id": rid, "text": q.text, "version": s.version}


def answer(s, rid, text, **kw):
    return step(s, question=context(s, rid), text=text, **kw)


@pytest.mark.parametrize("phrase", ["monochromatic", "less text", "more white space"])
def test_progress_and_history(phrase):
    s = project()
    t = answer(s, "look", phrase)
    assert Graph(t).reqs["access"] == Graph(s).reqs["access"]
    assert workspace(t).open_decisions == 1
    assert workspace(t).next_question.motivating_ids == ("cost",)
    assert Graph(t).reqs["look"].evidence[-1].quote == phrase
    assert t.revisions[-1].redlines[0].question_text == context(s, "look")["text"]
    assert (
        step(t, "restore", revision=1).revisions[-1].snapshot.requirements
        == s.revisions[0].snapshot.requirements
    )


def test_partial_and_review():
    s = answer(project(), "cost", "13500")
    assert workspace(s).open_decisions == 2
    assert "₹13,500" in context(s, "cost")["text"]
    assert Graph(s).reqs["cost"].classification == "Unclear"
    t = answer(s, "cost", "flexible")
    assert Graph(t).reqs["cost"].claim == "Budget ₹13,500 · flexible estimate"
    assert len(Graph(t).reqs["cost"].evidence) == 3
    t = answer(s, "cost", "strict")
    assert t.revisions[-1].redlines[0].outcome == "Pending"
    assert workspace(step(t, "all")).open_decisions == 1
    assert (
        workspace(
            step(t, "reject", target=t.revisions[-1].redlines[0].id)
        ).open_decisions
        == 2
    )


@pytest.mark.parametrize("text", ["yes", "$500", "100?", "maybe", "less text"])
def test_held(text):
    s = project()
    t = answer(s, "cost", text)
    assert t.revisions[-1].redlines[0].outcome == "Held"
    assert Graph(t).reqs == Graph(s).reqs


@pytest.mark.parametrize("field", ["id", "requirement_id", "text", "version"])
def test_forged_context(field):
    s = project()
    q = context(s, "look")
    q[field] = 2 if field == "version" else "cost"
    with pytest.raises(Failure):
        step(s, question=q, text="less text")


def test_numbered_answers():
    s = project()
    answers = {"look": "less text", "cost": "flexible"}
    text = "\n".join(
        f"{n}. {answers[q.motivating_ids[0]]}"
        for n, q in enumerate(workspace(s).questions, 1)
    )
    t = answer(s, "look", text, revision=1)
    assert workspace(t).open_decisions == 0
    assert Graph(t).reqs["access"] == Graph(s).reqs["access"]


@pytest.mark.parametrize(
    "value,outcome",
    [
        ("yes", "Pending"),
        ("no", "Accepted"),
        ("option 2", "Accepted"),
        ("3", "Accepted"),
        ("4", "Held"),
    ],
)
def test_future(value, outcome):
    s = state([("extra", "Possible later: printed posters", "ambiguity", "Unclear")])
    t = answer(s, "extra", value)
    assert t.revisions[-1].redlines[0].outcome == outcome
    assert workspace(t).open_decisions == int(outcome != "Accepted")


def test_unrelated_removal():
    s = state(
        [
            ("look", "Modern design", "ambiguity", "Unclear"),
            ("page", "contact page", "deliverable", "Confirmed"),
        ]
    )
    provider = Stub(
        {
            "changes": [
                {
                    "passage": 1,
                    "target": 0,
                    "kind": "Removal",
                    "category": "deliverable",
                    "choices": [],
                    "uncertain": False,
                }
            ]
        }
    )
    t = answer(s, "look", "Remove the contact page.", provider=provider)
    line = t.revisions[-1].redlines[0]
    assert line.target == "page" and line.outcome == "Pending"
    assert Graph(t).reqs == Graph(s).reqs


@pytest.mark.parametrize("obj", ["portal", "app"])
def test_complete_clauses(obj):
    first = f"We need a premium {obj} for our school."
    actions = "Students can search books and reserve titles, but we're unsure how payments will work."
    style = "We want the design to feel clean and elegant."
    cost = "Our budget is around £600, and we'd like to launch by the end of March."
    future = "We might add workshops later."
    s = run(
        f"{first} {actions} {style} {cost} {future}",
        [
            finding("deliverable", obj, first),
            finding("feature", "search books", actions),
            finding("ambiguity", "clean", style),
            finding("deadline", "launch", cost),
            finding("ambiguity", "payments will work", actions),
            finding("ambiguity", "how payments will work", actions),
            finding("ambiguity", "budget", cost),
            finding("ambiguity", "around £600", cost),
            finding("ambiguity", "later", future),
        ],
    ).state
    reqs = list(Graph(s).reqs.values())
    assert {r.claim for r in reqs if r.classification == "Confirmed"} == {
        obj,
        "students can search books",
        "students can reserve titles",
    }
    assert len(reqs) == 8
    assert len(next(r for r in reqs if r.claim.endswith(" design")).evidence) == 2


def test_only_gap_cited_for_compound_sentence():
    first = "We need an app."
    actions = "Members can view reports and download files, but we're unsure how payments will work."
    s = run(
        first + " " + actions,
        [
            finding("deliverable", "app", first),
            finding("missing", "payments", actions, "gap"),
        ],
    ).state
    reqs = Graph(s).reqs.values()
    assert {r.claim for r in reqs if r.classification == "Confirmed"} == {
        "app",
        "members can view reports",
        "members can download files",
    }
    assert workspace(s).open_decisions == 1
    assert all(r.evidence[0].quote == actions for r in reqs if r.category == "feature")
    for clause in [
        actions.replace("can", "might"),
        actions.replace("can", "cannot"),
        actions.replace("files", "files if approved"),
    ]:
        result = run(
            first + " " + clause,
            [
                finding("deliverable", "app", first),
                finding("missing", "payments", clause, "gap"),
            ],
        )
        assert not any(
            r.category == "feature" and r.classification == "Confirmed"
            for r in Graph(result.state).reqs.values()
        )


def bakery():
    import json
    from pathlib import Path

    from app.domain import ProjectState

    fixture = (
        Path(__file__).resolve().parents[2] / "frontend/public/synthetic-mixed.json"
    )
    return ProjectState.model_validate(json.loads(fixture.read_text())["state"])


@pytest.mark.parametrize(
    "choice",
    [
        "12 May",
        "May 12",
        "5 May",
        "The confirmed launch date for the Willow Bakery website is 12 May",
    ],
)
def test_choose_existing_launch_date(choice):
    s = bakery()
    t = answer(s, "date", choice)
    assert t.revisions[-1].redlines[0].outcome == "Accepted"
    original = Graph(s).reqs["date"]
    resolved = Graph(t).reqs["date"]
    assert resolved.classification == "Confirmed"
    assert resolved.evidence[:-1] == original.evidence
    assert resolved.evidence[-1].quote == choice
    assert workspace(t).open_decisions == 4
    assert workspace(t).next_question.motivating_ids == ("content",)
    assert Graph(step(t, "restore", revision=1)).reqs["date"] == original


@pytest.mark.parametrize(
    "replacement", ["January 15 2027", "January 15, 2027", "15 Jan 2027", "12 May 2027"]
)
def test_new_date_requires_approval(replacement):
    s = bakery()
    t = answer(s, "date", replacement)
    line = t.revisions[-1].redlines[0]
    assert line.outcome == "Pending"
    assert Graph(t).reqs == Graph(s).reqs
    assert Graph(step(t, "reject", target=line.id)).reqs == Graph(s).reqs
    u = step(t, "approve", target=line.id)
    assert Graph(u).reqs["date"].claim == "Launch date · " + replacement
    assert len(Graph(u).reqs["date"].evidence) == 3
    assert workspace(u).open_decisions == 4


@pytest.mark.parametrize(
    "ambiguous",
    [
        "5 May or 12 May",
        "May 12?",
        "Not 12 May",
        "February 29 2027",
        "15 January",
        "12 May if approved",
        "Launch date for another website is 12 May",
    ],
)
def test_ambiguous_date_keeps_question_and_specific_help(ambiguous):
    s = bakery()
    t = answer(s, "date", ambiguous)
    line = t.revisions[-1].redlines[0]
    assert line.outcome == "Held"
    assert "5 May or 12 May" in line.verification
    assert Graph(t).reqs == Graph(s).reqs
    assert context(t, "date")["text"] == context(s, "date")["text"]
    assert workspace(answer(t, "date", "12 May")).open_decisions == 4


def test_local_reply_never_uses_provider(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    monkeypatch.setattr(
        main, "split_provider", lambda: pytest.fail("unreserved inference")
    )
    client = TestClient(main.app)
    s = bakery()
    data = {
        "state": s.model_dump(mode="json"),
        "version": s.version,
        "action": "analyse",
        "question": context(s, "date"),
        "text": "12 May",
    }
    response = client.post("/scope/reply-local", json=data)
    assert response.status_code == 200
    assert response.json()["usage"] is None
    data["text"] = "Please add a new contact page."
    assert client.post("/scope/reply-local", json=data).status_code == 428
