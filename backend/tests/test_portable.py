"""Synthetic local files. Opening a file never needs an analysis provider."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def backup():
    path = Path(__file__).resolve().parents[2] / "frontend/public/synthetic-mixed.json"
    return {
        "format": "fineprint-project",
        "version": 1,
        "state": json.loads(path.read_text())["state"],
        "demo": True,
        "preferences": {
            "width": 30,
            "review": False,
            "evidence": True,
            "panel": True,
            "full": False,
            "alternatives": True,
            "branches": [],
            "fold": None,
            "selected": None,
            "reply": "こんにちは",
            "questionVersion": 1,
        },
    }


def test_roundtrip_local_project():
    raw = backup()
    r = client.post("/scope/open", json=raw)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json()["backup"] == raw
    assert r.json()["workspace"]["open_decisions"] == 5


@pytest.mark.parametrize(
    "change",
    [
        "version",
        "schema",
        "extra",
        "evidence",
        "head",
        "question",
        "cycle",
        "duplicate",
    ],
)
def test_refuse_invalid_files(change):
    data = backup()
    state = data["state"]
    snap = state["revisions"][0]["snapshot"]
    if change == "version":
        data["version"] = 2
    elif change == "schema":
        state["schema_version"] = "2"
    elif change == "extra":
        data["preferences"]["api_key"] = "synthetic"
    elif change == "evidence":
        snap["requirements"][0]["evidence"][0]["quote"] = "Mismatched"
    elif change == "head":
        state["version"] = 5
    elif change == "question":
        data["preferences"]["questionVersion"] = 2
    elif change == "cycle":
        snap["requirements"][0]["parent_id"] = snap["requirements"][0]["id"]
    raw = json.dumps(data)
    if change == "duplicate":
        raw = '{"version":2,' + raw[1:]
    result = client.post(
        "/scope/open", content=raw, headers={"Content-Type": "application/json"}
    )
    assert result.status_code == 422
    assert "Willow" not in result.text
