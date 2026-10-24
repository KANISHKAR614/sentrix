"""'Wrong result? Report it': consent required, text masked, appended to a local file, never retrained on."""
import json

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "FEEDBACK_FILE", tmp_path / "feedback" / "feedback.jsonl")
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


BODY = {"result_id": "abcdefgh", "masked_text": "Your Jio plan ends today, call 9876543210 or mail me@x.com",
        "predicted_verdict": "scam", "predicted_probability": 0.7, "correction": "safe",
        "detected_language": "kn", "model_version": "sentrix-test"}


def test_feedback_requires_consent(client):
    r = client.post("/api/feedback", json={**BODY, "consent": False})
    assert r.status_code == 400 and r.json()["error_code"] == "CONSENT_REQUIRED"
    assert not main.FEEDBACK_FILE.exists()


def test_feedback_saved_masked(client):
    r = client.post("/api/feedback", json={**BODY, "consent": True})
    assert r.status_code == 200 and r.json() == {"saved": True}
    rows = [json.loads(line) for line in main.FEEDBACK_FILE.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    row = rows[0]
    assert "9876543210" not in row["masked_text"] and "me@x.com" not in row["masked_text"]  # masked again server-side
    assert row["predicted_verdict"] == "scam" and row["correction"] == "safe" and row["detected_language"] == "kn"


def test_metrics_exposes_scoring_rule(client):
    body = client.get("/api/metrics").json()
    assert body["scoring"]["weights"]["official_link"] == -25 and isinstance(body["pipeline_eval"], dict)
