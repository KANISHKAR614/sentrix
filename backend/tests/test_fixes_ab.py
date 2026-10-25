"""Fix A (copied web / shopping page detector) and Fix B (shortener links, wa.me, amzn.to / youtu.be)."""
import pytest
from fastapi.testclient import TestClient

from app.brands import official_owner
from app.linkrules import is_chat_link, is_shortener
from app.main import app
from app.pagedetect import detect_page

AMAZON_PAGE = """Hello, sign in Account & Lists Returns & Orders Cart
boAt Rockerz 450 Bluetooth Headphones
4.2 out of 5 | 12,345 ratings
M.R.P.: ₹3,990  -75%  ₹999  Inclusive of all taxes
FREE delivery Tomorrow. Sold by Cloudtail India
Add to Cart   Buy Now
About this item"""


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


def post(client, text, **kw):
    r = client.post("/api/analyze", json={"text": text, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def adj(body):
    return {a["kind"]: a for a in body["score_breakdown"]["adjustments"]}


# ------------------------------------------------------------------ Fix B
def test_shortener_list_is_not_the_brand_short_links():
    assert is_shortener("bit.ly") and is_shortener("www.tinyurl.com")
    assert not is_shortener("amzn.to") and not is_shortener("youtu.be") and not is_shortener("wa.me")
    assert official_owner("amzn.to").name == "Amazon" and official_owner("youtu.be").name == "YouTube"
    assert official_owner("amzn.to.evil.xyz") is None
    assert is_chat_link("wa.me") and not is_chat_link("amzn.to")


def test_bare_shortener_is_suspicious_not_scam(client):
    b = post(client, "bit.ly/abc123")
    assert b["verdict"] == "suspicious" and b["probability"] == 0.5
    assert b["score_breakdown"]["base_source"] == "shortener"
    assert b["urls"][0]["shortener"] and not any(e["kind"] == "url_model" for e in b["evidence"])


def test_shortener_with_suspicious_word_can_be_scam(client):
    b = post(client, "bit.ly/kyc-update-login")
    assert b["verdict"] == "scam" and "shortener_word" in adj(b)


def test_casual_message_with_shortener_has_floor(client):
    b = post(client, "hi, the photos from saturday are here bit.ly/abc123")
    assert b["probability"] >= 0.5 and b["verdict"] != "safe"


def test_amazon_short_link_is_not_flagged_as_shortener(client):
    b = post(client, "https://amzn.to/3abcdef", type="url")
    assert not b["urls"][0]["shortener"]
    assert not any(e["kind"] == "url_shortener" for e in b["evidence"])


def test_wa_me_is_evidence_and_red_flag_with_brand_claim(client):
    plain = post(client, "message me here: https://wa.me/919876543210")
    assert any(e["kind"] == "whatsapp_chat" for e in plain["evidence"]) and "whatsapp_claim" not in adj(plain)
    claim = post(client, "SBI: your KYC is pending. Message our officer on https://wa.me/919876543210")
    assert "whatsapp_claim" in adj(claim) and any(e["kind"] == "whatsapp_claim" for e in claim["evidence"])


# ------------------------------------------------------------------ Fix A
def test_detects_shopping_page():
    d = detect_page(AMAZON_PAGE)
    assert d and d["kind"] == "shopping_page" and len(d["cues"]) >= 4


@pytest.mark.parametrize("text", [
    "Your parcel is on hold. Pay a delivery fee at http://x.example to release it. Free delivery after payment.",
    "Hi, can you buy now the tickets? Sold by the organiser. See you at 5.",
    "Amazon: Your order has been shipped. Delivery by tomorrow. Sold by Cloudtail.",
])
def test_ordinary_messages_are_not_pages(text):
    assert detect_page(text) is None


def test_fake_login_page_stays_a_message():
    assert detect_page(AMAZON_PAGE + "\nPlease verify your password and OTP to continue") is None


def test_page_handoff(client):
    b = post(client, AMAZON_PAGE)
    assert b["page_detected"]["kind"] == "shopping_page" and not b["page_detected"]["message_analyzed"]
    assert b["message"]["probability"] is None
    forced = post(client, AMAZON_PAGE, as_message=True)
    assert forced["page_detected"]["message_analyzed"] and forced["message"]["probability"] is not None
    assert post(client, "hello, lunch at one?")["page_detected"] is None
