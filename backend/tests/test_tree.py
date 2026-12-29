import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tree_samples import DEST, synthetic

client = TestClient(app)


@pytest.mark.parametrize("name", ["mixed", "crowded"])
def test_demo_is_current_projection(name):
    saved = json.loads((DEST / f"synthetic-{name}.json").read_text())
    assert saved == synthetic(name == "crowded")


def test_read_only_impact():
    body = {"state": synthetic()["state"], "changed_id": "catalogue"}
    result = client.post("/scope/ripple", json=body)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert [i["id"] for i in result.json()["direct"]] == ["orders"]
    assert len(result.json()["indirect"]) == 3
    assert client.post("/scope/ripple", json=body).json() == result.json()
    body["changed_id"] = "private-unknown"
    bad = client.post("/scope/ripple", json=body)
    assert bad.status_code == 422 and "private-unknown" not in bad.text


def test_title_size_before_provider():
    payload = {"source_id": "client", "title": "x" * 81, "text": "private"}
    result = client.post("/analyse/verified", json=payload)
    assert result.status_code == 422 and "private" not in result.text
