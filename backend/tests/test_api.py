import io
import re
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.i18n_text import EVIDENCE
from app.main import app

KYC_SCAM = ("URGENT: Dear customer, your bank KYC expires today. Verify and update details at "
            "http://secure-kyc-update.example/verify or your account will be blocked. Call 9876543210.")
TAMIL_SCAM = "உங்கள் வங்கி கணக்கு முடக்கப்படும். உடனே இணைப்பை கிளிக் செய்யவும்: http://secure-kyc-update.example"


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False  # the 30/min limit is per IP; the test client is one IP
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


def analyze(client, text, type_="auto"):
    r = client.post("/api/analyze", json={"text": text, "type": type_})
    assert r.status_code == 200, r.text
    return r.json()


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert "x-process-time" in r.headers


def test_root_health_alias(client):
    """/health is the deployment probe (Hugging Face Space); same body as /api/health."""
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == client.get("/api/health").json()


def test_kyc_scam_scores_higher_than_lunch(client):
    scam = analyze(client, KYC_SCAM)
    ham = analyze(client, "see you at lunch tomorrow")
    assert scam["probability"] > ham["probability"]
    assert scam["verdict"] == "scam"
    assert ham["verdict"] == "safe"
    assert scam["urls"] and scam["urls"][0]["domain"] == "secure-kyc-update.example"


def test_ip_host_url_gets_evidence(client):
    r = analyze(client, "http://192.168.10.5/login")
    assert r["input_type"] == "url"
    kinds = {e["kind"] for e in r["urls"][0]["evidence"]}
    assert "url_ip" in kinds
    assert r["urls"][0]["features"]["has_ip_host"] == 1


def test_empty_input_400(client):
    r = client.post("/api/analyze", json={"text": "   ", "type": "auto"})
    assert r.status_code == 400
    body = r.json()
    assert body["error_code"] == "EMPTY_INPUT" and body["message_en"] and body["message_ta"]


def test_too_long_400(client):
    r = client.post("/api/analyze", json={"text": "a" * 5001})
    assert r.status_code == 400 and r.json()["error_code"] == "INPUT_TOO_LONG"


def test_graph_edges_reference_existing_nodes(client):
    for text in (KYC_SCAM, TAMIL_SCAM, "http://192.168.10.5/login", "see you at lunch tomorrow"):
        g = analyze(client, text)["graph"]
        ids = {n["id"] for n in g["nodes"]}
        assert len(ids) == len(g["nodes"])
        for e in g["edges"]:
            assert e["source"] in ids and e["target"] in ids
            assert e["label_en"] and e["label_ta"]
        assert {"message", "assessment", "report"} <= {n["type"] for n in g["nodes"]}


def test_tamil_input_limited_with_tamil_evidence(client):
    r = analyze(client, TAMIL_SCAM)
    assert r["language"] == "tamil"
    assert r["tamil_limited"] is True
    assert r["tamil_notice_ta"]
    tamil_terms = [t for e in r["evidence"] for t in e["terms"] if re.search(r"[஀-௿]", t)]
    assert "முடக்கப்படும்" in tamil_terms and "உடனே" in tamil_terms
    assert re.search(r"[஀-௿]", r["explanation_ta"])
    assert r["probability"] >= 0.4


def test_every_evidence_kind_has_tamil_label(client):
    for kind, t in EVIDENCE.items():
        assert t["label_ta"].strip(), kind
        assert t["detail_ta"].strip(), kind
        assert re.search(r"[஀-௿]", t["label_ta"]), kind
    seen = analyze(client, KYC_SCAM)["evidence"] + analyze(client, "bit.ly/abc123")["evidence"]
    for e in seen:
        assert e["label_ta"].strip() and e["detail_ta"].strip()


def test_phone_masked_in_report(client):
    r = analyze(client, KYC_SCAM)
    assert "9876543210" not in r["report"]["masked_text"]
    assert r["report"]["masked_text"].count("10") >= 1


@pytest.mark.parametrize("lang", ["en", "ta"])
def test_obsidian_export_zip(client, lang):
    result = analyze(client, KYC_SCAM)
    r = client.post("/api/export/obsidian", json={"result": result, "language": lang})
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert z.testzip() is None
    names = [n.rsplit("/", 1)[-1][:-3] for n in z.namelist()]
    assert f"Message-{result['id']}" in names
    assert "Domain-secure-kyc-update.example" in names
    assert any(n.startswith("Evidence-") for n in names) and any(n.startswith("URL-") for n in names)
    for n in z.namelist():
        content = z.read(n).decode("utf-8")
        assert "9876543210" not in content
        assert not re.search(r"(?<!\d)\d{10}(?!\d)", content), n
        assert content.startswith("---\ntype: ")
        assert "#sentrix/" in content
        for link in re.findall(r"\[\[([^\]]+)\]\]", content):
            assert link in names, f"dangling wikilink {link} in {n}"
    if lang == "ta":
        assert "சான்றுகள்" in z.read(f"SENTRIX/Message-{result['id']}.md").decode("utf-8")


def test_metrics(client):
    r = client.get("/api/metrics")
    assert r.status_code == 200
    m = r.json()
    assert m["data_source"].startswith("kaggle") and "tamil_data_found" in m
    assert m["text"]["logistic_regression"]["overall"]["f1"] > 0.8
