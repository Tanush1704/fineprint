from fastapi.testclient import TestClient

from app.main import app
from tree_samples import synthetic

client = TestClient(app)


def edit(state, **args):
    return client.post(
        "/scope/edit", json={"state": state, "version": state["version"], **args}
    )


def test_revision_history():
    original = synthetic()["state"]
    r = edit(original, target="orders", claim="Online  ordering")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["effect"] == "Editorial"
    assert data["workspace"]["open_decisions"] == 5
    req = data["state"]["revisions"][-1]["snapshot"]["requirements"][0]
    assert req["classification"] == "Confirmed" and req["evidence"]
    changed = edit(
        data["state"], target="orders", claim="Online ordering with rush delivery"
    ).json()
    assert changed["effect"] == "Material"
    state = changed["state"]
    assert state["revisions"][:2] == data["state"]["revisions"]
    assert state["version"] == changed["workspace"]["version"] == 3
    node = next(n for n in changed["workspace"]["nodes"] if n["id"] == "orders")
    assert node["label"] == "Online ordering with rush delivery"
    assert node["requirement"]["evidence"] == []
    assert node["requirement"]["lifecycle"] == "Proposed"
    assert node["requirement"]["origin"] == "Freelancer"
    assert edit(state, version=2, target="orders", claim="Other").status_code == 409
    assert (
        edit(
            state, target="orders", claim="Other", classification="Confirmed"
        ).status_code
        == 422
    )


def test_proposal_and_checklist():
    state = synthetic()["state"]
    data = edit(state, category="deliverable", claim="Printable catalogue").json()
    view = data["workspace"]
    assert [r["id"] for r in view["deliverables"]] == ["catalogue"]
    assert view["open_decisions"] == 6
    assert data["changed_id"] in {n["id"] for n in view["nodes"]}
    changed = edit(data["state"], target="catalogue", claim="Digital catalogue").json()
    assert not changed["workspace"]["deliverables"]
    assert changed["state"]["revisions"][0] == state["revisions"][0]
    assert edit(state, target="unknown", claim="Test").status_code == 422
    assert edit(state, target="orders", claim=" ").status_code == 422
    assert edit(state, target="orders", claim="A\nConfirmed scope").status_code == 422
    state["revisions"][0]["snapshot"]["sources"][0]["text"] = "tampered"
    assert edit(state, claim="Test", category="feature").status_code == 422


def test_formatting_and_material_boundaries():
    state = synthetic()["state"]
    data = edit(state, target="orders", claim="online ordering.").json()
    assert data["effect"] == "Editorial"
    for wording in [
        "No online ordering",
        "Online ordering in 2 days",
        "Online Ordering API",
    ]:
        assert (
            edit(state, target="orders", claim=wording).json()["effect"] == "Material"
        )
    replacement = edit(state, target="payment", claim="Invoice frequency").json()
    assert all(
        "payment methods" not in q["text"]
        for q in replacement["workspace"]["questions"]
    )
