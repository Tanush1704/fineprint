"""Synthetic Split View tests. The real provider is opt-in through Playwright."""

import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from test_scope import state

from app import main
from app.analysis import Completion, Failure, Transient
from app.edit import Edit, revise
from app.split import Command, apply


def project(method="Ordering method"):
    return state(
        [
            ("method", method, "feature", "Unclear"),
            ("site", "Website", "deliverable", "Confirmed"),
            ("activity", "Customers browse products", "feature", "Confirmed"),
            ("detail", "Order notifications", "feature", "Missing"),
            ("limit", "Without online payments", "exclusion", "Confirmed"),
            ("budget", "Fixed budget", "constraint", "Confirmed"),
            ("other", "Private unrelated topic", "ambiguity", "Unclear"),
        ],
        links=[("method", "detail")],
    )


def suggestion(label):
    return {
        "label": label,
        "explanation": f"Could use {label}",
        "impact": f"May require {label} setup",
        "responsibilities": "Discuss ownership",
        "dependencies": ["Support coverage"],
        "follow_up": ["Who monitors orders?"],
    }


def batch(mode="Exclusive", labels=("WhatsApp only", "Contact form only")):
    return {"relationship": mode, "interpretations": [suggestion(s) for s in labels]}


class Stub:
    name = "test"
    model = "fixture"

    def __init__(self, reply):
        self.calls = []
        self.reply = reply

    async def extract(self, prompt, payload, schema):
        self.calls.append(json.loads(payload))
        if isinstance(self.reply, Exception):
            raise self.reply
        return Completion(
            content=json.dumps(self.reply), input_tokens=50, output_tokens=30
        )


def run(head, provider=None, target="method", action="explore", **kwargs):
    def factory():
        assert provider is not None
        return provider

    cmd = Command(
        state=head,
        version=kwargs.pop("version", head.version),
        target=target,
        action=action,
        **kwargs,
    )
    return asyncio.run(apply(cmd, factory))


def test_cache_selection_ripple_and_reconsider():
    original = project("Only one ordering method")
    provider = Stub(batch())
    expanded = run(original, provider)
    assert len(provider.calls) == 1
    payload = provider.calls[0]
    assert payload["wording"] == ["Only one ordering method"]
    assert "Private unrelated topic" not in str(payload)
    assert ["constraint", "Fixed budget"] in payload["confirmed"]
    assert ["exclusion", "Without online payments"] in payload["confirmed"]
    assert expanded.usage.input_tokens == 50
    snap = expanded.state.revisions[-1].snapshot
    first, second = snap.alternatives
    assert first.details.source_version == 1 and not first.member_ids
    assert all(
        a.origin == "AI" and a.lifecycle == "Proposed" and not a.preferred
        for a in snap.alternatives
    )
    assert snap.requirements == original.revisions[0].snapshot.requirements
    assert expanded.ripple.direct[0].id == "detail"
    assert "site" in expanded.ripple.unaffected
    picked = run(expanded.state, target=first.id, action="select")
    a, b = picked.state.revisions[-1].snapshot.alternatives
    assert a.preferred and a.lifecycle == "Proposed" and b.lifecycle == "Inactive"
    assert picked.workspace.deliverables == expanded.workspace.deliverables
    assert picked.workspace.open_decisions == expanded.workspace.open_decisions
    assert picked.state.revisions[1].snapshot == snap
    cached = run(picked.state)
    assert cached.cached and not cached.usage and cached.state == picked.state
    restored = run(cached.state, target=second.id, action="reconsider")
    assert restored.state.revisions[-1].snapshot.alternatives[1] == second


@pytest.mark.parametrize(
    "mode,labels,expected",
    [
        ("Compatible", ("Chat assistance", "Integrated checkout"), "Compatible"),
        ("Exclusive", ("Chat assistance", "Integrated checkout"), "Unknown"),
        ("Compatible", ("Email only", "Phone only"), "Unknown"),
        ("Unknown", ("Email", "Phone"), "Unknown"),
    ],
)
def test_coexistence(mode, labels, expected):
    result = run(project(), Stub(batch(mode, labels)))
    assert result.workspace.groups[-1].mode == expected
    for a in result.state.revisions[-1].snapshot.alternatives:
        result = run(result.state, target=a.id, action="select")
    assert all(a.preferred for a in result.state.revisions[-1].snapshot.alternatives)


def test_other_does_not_trigger_or_block_generation():
    manual = run(project(), action="other", label="Postal orders")
    result = run(manual.state, Stub(batch(labels=["Email"])))
    first, second = result.state.revisions[-1].snapshot.alternatives
    assert first.origin == "Freelancer" and second.origin == "AI"
    assert len(result.workspace.groups) == 2


def test_stale_change_and_unrelated_edit():
    expanded = run(project(), Stub(batch()))
    old = expanded.state.revisions[-1].snapshot.alternatives[0]
    edited = revise(
        Edit(state=expanded.state, version=2, target="other", claim="Unrelated edit")
    )
    assert run(edited.state).cached
    changed = revise(
        Edit(
            state=edited.state, version=3, target="method", claim="Pickup arrangements"
        )
    )
    assert next(n for n in changed.workspace.nodes if n.id == old.id).outdated
    with pytest.raises(Failure, match="outdated"):
        run(changed.state, target=old.id, action="select")
    with pytest.raises(Failure, match="changed"):
        run(changed.state, version=3)
    fresh = run(changed.state, Stub(batch(labels=["Store pickup"])))
    assert len(fresh.state.revisions[-1].snapshot.alternatives) == 3


@pytest.mark.parametrize("target", ["site", "limit", "absent"])
def test_no_provider_on_clear_scope(target):
    with pytest.raises(Failure):
        run(project(), target=target)


@pytest.mark.parametrize(
    "invalid",
    [
        {},
        batch(labels=[]),
        batch(labels=["Email", "email!"]),
        batch(labels=["Online payments"]),
        batch(labels=["Stripe checkout"]),
        batch(labels=["Sequential ordering only"]),
        batch(labels=["Client approved delivery"]),
        batch(labels=["Delivery in 12 days"]),
        batch(labels=["One", "Two", "Three", "Four"]),
        TimeoutError(),
        Transient(),
        Failure(429, "limit"),
        Failure(503, "unavailable"),
    ],
)
def test_failure_is_atomic(invalid):
    original = project()
    before = original.model_dump_json()
    provider = Stub(invalid)
    with pytest.raises(Failure):
        run(original, provider)
    assert len(provider.calls) == 1 and original.model_dump_json() == before


def test_concurrent_generation_is_rejected(monkeypatch):
    monkeypatch.setattr(main, "recent", main.deque())
    provider = Stub(batch())
    monkeypatch.setattr(main, "configured", lambda: provider)
    payload = {
        "state": project().model_dump(mode="json"),
        "target": "method",
        "version": 1,
        "action": "explore",
    }
    client = TestClient(main.app)
    key = ("root", 1, "method")
    main.exploring.add(key)
    try:
        assert client.post("/scope/interpretations", json=payload).status_code == 409
        assert not provider.calls
    finally:
        main.exploring.discard(key)
    assert client.post("/scope/interpretations", json=payload).status_code == 200
    assert len(provider.calls) == 1 and not main.exploring


def test_order_intake_does_not_assume_a_gateway():
    head = state(
        [
            ("method", "Ordering methods", "feature", "Unclear"),
            ("catalog", "Customers can view prices", "feature", "Confirmed"),
        ]
    )
    provider = Stub(batch(labels=["Payment gateway"]))
    with pytest.raises(Failure, match="separate decision"):
        run(head, provider)
    assert "boundary" in provider.calls[0]


def test_invalid_reply_reports_real_usage_without_state(monkeypatch):
    provider = Stub(batch(labels=["Email", "Email"]))
    monkeypatch.setattr(main, "configured", lambda: provider)
    monkeypatch.setattr(main, "recent", main.deque())
    response = TestClient(main.app).post(
        "/scope/interpretations",
        json={
            "state": project().model_dump(mode="json"),
            "action": "explore",
            "version": 1,
            "target": "method",
        },
    )
    assert response.status_code == 502
    assert response.json()["usage"]["input_tokens"] == 50
    assert "state" not in response.json()
