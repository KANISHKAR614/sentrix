"""Phase 3B: brand–domain consistency, sender checks and the transparent combined score."""
import pytest
from fastapi.testclient import TestClient

from app import scoring
from app.brands import brand_link_check, classify_sender, find_brands, registered_domain
from app.main import STATE, app
from app.translator import TranslatorService

JIO_OK = "Your Jio plan expires today. Recharge now at https://www.jio.com/r/abc123 to keep enjoying unlimited calls."
JIO_FAKE = "Your Jio plan expires today. Recharge now at http://jio.com.verify-now.xyz/r/abc123 to keep your number."


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


def post(client, text, sender=None, type_="auto"):
    r = client.post("/api/analyze", json={"text": text, "type": type_, "sender": sender})
    assert r.status_code == 200, r.text
    return r.json()


def adj(body):
    return {a["kind"]: a for a in body["score_breakdown"]["adjustments"]}


# ------------------------------------------------------------------ registered domains
@pytest.mark.parametrize("host,reg", [
    ("www.jio.com", "jio.com"),
    ("jio.com.verify-now.xyz", "verify-now.xyz"),          # lookalike: the real domain is verify-now.xyz
    ("netbanking.hdfc.bank.in", "hdfc.bank.in"),           # RBI .bank.in zone is a public suffix here
    ("hdfc.bank.in.kyc-update.top", "kyc-update.top"),
    ("www.sbi.co.in", "sbi.co.in"),
])
def test_registered_domain(host, reg):
    assert registered_domain(host)[0] == reg


def test_brand_link_check_official_lookalike_mismatch():
    jio = find_brands("Your Jio recharge is due")
    assert [b.id for b in jio] == ["jio"]
    assert brand_link_check(jio, ["www.jio.com"])["status"] == "official"
    look = brand_link_check(jio, ["jio.com.verify-now.xyz"])
    assert look == {"status": "mismatch", "brand": "Jio", "domain": "verify-now.xyz"}
    assert brand_link_check(jio, ["www.jio.com", "bit.ly"])["status"] == "mismatch"  # every link must be official
    assert brand_link_check(find_brands("HDFC Bank alert"), ["netbanking.hdfc.bank.in"])["status"] == "official"
    assert brand_link_check(find_brands("SBI YONO"), ["onlinesbi.sbi"])["status"] == "official"  # whole .sbi TLD
    assert brand_link_check([], ["bit.ly"]) is None and brand_link_check(jio, []) is None


def test_brand_aliases_whole_words_and_indic():
    assert find_brands("Jiofi router for sale") == []          # "Jio" only as a whole word
    assert [b.id for b in find_brands("ನಿಮ್ಮ ಜಿಯೋ ಪ್ಲಾನ್")] == ["jio"]   # Kannada spelling


@pytest.mark.parametrize("sender,kind", [
    ("AX-HDFCBK", "dlt"), ("jm-jioinf", "dlt"), ("VM-SBIINB-S", "dlt"),
    ("+91 98765 43210", "mobile"), ("9876543210", "mobile"), ("09876543210", "mobile"),
    ("HDFC Bank", "other"), ("12345", "other"), ("", None), (None, None),
])
def test_classify_sender(sender, kind):
    assert classify_sender(sender) == kind


# ------------------------------------------------------------------ combined score (unit)
def test_url_risk_points_and_clipping():
    assert scoring.url_risk_points(0.5) == 0 and scoring.url_risk_points(0.75) == 20 and scoring.url_risk_points(1.0) == 40
    b = scoring.combine(0.95, "message", {"url": "x", "probability": 1.0}, {"status": "mismatch", "brand": "Jio",
                        "domain": "a.xyz"}, "mobile", "telecom", "••••10")
    assert b["final"] == 1.0 and b["clipped"] is True            # 95 + 40 + 30 + 20 clipped to 100
    low = scoring.combine(0.05, "message", None, {"status": "official", "brand": "Jio", "domain": "jio.com"}, "dlt", None)
    assert low["final"] == 0.0 and low["clipped"] is True       # 5 - 25 - 10 clipped to 0
    url_only = scoring.combine(0.9, "url", {"url": "x", "probability": 0.9}, None, None, None)
    assert url_only["adjustments"] == [] and url_only["final"] == 0.9  # URL risk is not counted twice


# ------------------------------------------------------------------ combined score through the API
def test_official_jio_link_lowers_score(client):
    body = post(client, JIO_OK)
    a = adj(body)
    assert a["official_link"]["points"] == scoring.OFFICIAL_LINK and "url_risk" not in a  # official links add no risk
    assert body["score_breakdown"]["base_source"] == "message"
    assert body["probability"] == pytest.approx(max(0, body["message"]["probability"] * 100 - 25) / 100, abs=1e-3)
    assert any(e["kind"] == "official_link" and e["terms"] == ["Jio", "jio.com"] for e in body["evidence"])


def test_lookalike_link_is_brand_mismatch(client):
    body = post(client, JIO_FAKE)
    a = adj(body)
    assert a["brand_mismatch"]["params"] == {"brand": "Jio", "domain": "verify-now.xyz"}
    ev = next(e for e in body["evidence"] if e["kind"] == "brand_mismatch")
    assert ev["detail_en"] == "Claims to be Jio but links to verify-now.xyz"
    assert body["probability"] > post(client, JIO_OK)["probability"]


def test_sender_dlt_and_mobile(client):
    base = post(client, JIO_OK)["probability"]
    dlt = post(client, JIO_OK, sender="JM-JIOINF")
    assert adj(dlt)["sender_dlt"]["points"] == scoring.SENDER_DLT and dlt["sender_type"] == "dlt"
    assert dlt["probability"] == pytest.approx(max(0, base - 0.10), abs=1e-3)
    mob = post(client, "Your SBI account is blocked. Update KYC now.", sender="+91 98765 43210")
    a = adj(mob)
    assert a["sender_mobile"]["params"]["category"] == "bank" and "98765" not in a["sender_mobile"]["params"]["sender"]
    plain = post(client, "see you at lunch tomorrow", sender="9876543210")  # no bank/telecom/government claim
    assert "sender_mobile" not in adj(plain)
    assert adj(post(client, JIO_OK, sender=""))  == adj(post(client, JIO_OK))  # empty sender: no effect


def test_risky_unbranded_link_adds_bounded_points(client):
    body = post(client, "hi, the photos from saturday are here http://photos-share-now.xyz/abc123")
    a = adj(body)
    u = body["urls"][0]["probability"]
    if u > 0.5:
        assert a["url_risk"]["points"] == scoring.url_risk_points(u) <= scoring.URL_RISK_MAX
    else:
        assert "url_risk" not in a


def test_brand_found_through_translation(client):
    """A Kannada Jio reminder: the brand is matched in the original (ಜಿಯೋ) and in the English translation."""
    kn = "ನಿಮ್ಮ ಜಿಯೋ ಪ್ಲಾನ್ ನಾಳೆ ಮುಗಿಯುತ್ತದೆ. ರೀಚಾರ್ಜ್ ಮಾಡಲು www.jio.com/r/abc123 ಗೆ ಭೇಟಿ ನೀಡಿ."

    class Fake:
        name = "fake"

        def translate(self, text, lang):
            return "Your Jio plan ends tomorrow. Visit www.jio.com/r/abc123 to recharge."

    old = STATE["translator"]
    svc = TranslatorService("none")
    svc.use(Fake())
    STATE["translator"] = svc
    try:
        body = post(client, kn)
    finally:
        STATE["translator"] = old
    assert body["translated"] and "Jio" in body["brands"] and "official_link" in adj(body)


def test_legacy_max_mode_matches_old_rule():
    from app.analyzer import Models, analyze
    m = Models.load()
    r = analyze(m, "hi, the photos are here bit.ly/abc123", combine="max")
    assert r["score_breakdown"] is None
    assert r["probability"] == round(max([r["message"]["probability"]] + [u["probability"] for u in r["urls"]]), 4)
