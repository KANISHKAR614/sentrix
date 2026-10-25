"""Phase 6: Shopping Scam Check (rule-based prototype)."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.shopping import (FAKE_AT, PRICE_FAR_BELOW, check_offer, find_category, find_product, parse_price, read_price)


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


def kinds(r):
    return {a["kind"] for a in r["adjustments"]}


@pytest.mark.parametrize("text,value", [("₹2,999", 2999), ("Rs. 2999", 2999), ("2,999/-", 2999), ("₹2.9k", 2900),
                                        ("INR 1,49,900", 149900), ("Rs 1.5 lakh", 150000), ("F400", 400)])
def test_price_parsing(text, value):
    assert parse_price(text) == value


def test_price_with_mrp_and_discount_and_ocr_rupee_misread():
    assert read_price("V82% 2199 F400").price == 400
    r = read_price("MRP 2,245 2299 (86% OFF)")  # OCR read ₹299 as 2299
    assert (r.price, r.mrp, r.discount_pct) == (299, 2245, 86)
    assert read_price("Model 5070 Ti, 165Hz").price is None


def test_product_and_category_matching():
    assert find_product("Apple iPhone 17e 256GB")["id"] == "iphone-17e"
    assert find_product("iPhone 17 256GB")["id"] == "iphone-17"
    assert find_product("Samsung Galaxy S26 Ultra")["id"] == "galaxy-s26-ultra"
    assert find_category("Men Comfort Printed Casual Shirt") == "clothing"
    assert find_category("pressure cooker 5L") == "kitchen"


def test_price_ratio():
    far = check_offer("Apple iPhone 17 brand new ₹19,999", [])
    assert "price_far_below" in kinds(far) and far["ratio"] < 0.3 and far["reference"]["source"]
    mid = check_offer("Apple iPhone 17 brand new ₹45,000", [])
    assert "price_below" in kinds(mid)
    fine = check_offer("Apple iPhone 17 ₹99,900", [])
    assert not kinds(fine) & {"price_far_below", "price_below"} and fine["verdict"] == "ok"


def test_brand_price_plus_payment_flags_is_likely_fake():
    r = check_offer("iPhone 17 sealed box only ₹4,999. UPI only, no COD. DM to order. Pay to deals99@ybl", [])
    assert {"price_impossible", "payment", "personal_payee", "dm_to_order", "price_and_payment"} <= kinds(r)
    assert r["verdict"] == "fake" and r["score"] >= FAKE_AT


@pytest.mark.parametrize("text", [
    "TECHMAZE Earbud Buds 2A 82% 2,199 ₹400 Add to cart",              # unknown brand, big discount
    "French Essence Perfume UPTO 80% OFF Sale ends in 08:06:05 ₹82",    # countdown + big discount
    "HERE&NOW Men Casual Shirt MRP ₹2,245 ₹299 (86% OFF)",              # house brand
])
def test_big_discount_countdown_and_cheap_unknown_brands_are_not_flagged(text):
    r = check_offer(text, [])
    assert r["verdict"] == "ok", r


def test_urgency_alone_is_not_enough():
    r = check_offer("Cotton saree ₹499 only 2 left, today only", [])
    assert "urgency" in kinds(r) and r["verdict"] == "ok"


def test_official_marketplace_link_and_screen(client):
    b = client.post("/api/shopping-check", json={"text": "Apple iPhone 17 ₹99,900", "url": "https://www.amazon.in/dp/B0TEST"}).json()
    assert "official_link" in kinds(b)
    s = check_offer("Amazon's Choice Visit the ASUS Store Add to Cart", [])
    assert "marketplace_screen" in kinds(s) and -s["adjustments"][0]["points"] < 30  # smaller than a verified link


def test_lookalike_shop_link(client):
    b = client.post("/api/shopping-check", json={"text": "Apple iPhone 17 ₹9,999", "url": "http://apple-sale-india.shop/iphone"}).json()
    assert "shop_link" in kinds(b)


def test_shopping_check_api_validation(client):
    assert client.post("/api/shopping-check", json={"text": " "}).status_code == 400
    assert PRICE_FAR_BELOW > 0


def test_shopping_page_handoff(client):
    page = ("Hello, sign in Account & Lists Returns & Orders Cart Apple iPhone 17 4.5 out of 5 | 1,234 ratings "
            "M.R.P.: ₹99,900 ₹2,999 Inclusive of all taxes Sold by Appario Add to Cart Buy Now")
    a = client.post("/api/analyze", json={"text": page}).json()
    assert a["page_detected"] and not a["page_detected"]["message_analyzed"]
    s = client.post("/api/shopping-check", json={"text": page}).json()
    assert s["product"] == "iPhone 17" and "price_impossible" in kinds(s)


def test_impossible_price_alone_is_likely_fake():
    r = check_offer("Apple iPhone 17 brand new ₹2,999", [])
    assert "price_impossible" in kinds(r) and r["verdict"] == "fake" and r["score"] >= FAKE_AT
    on_screen = check_offer("Amazon's Choice Apple iPhone 17 ₹2,999 Add to Cart", [])  # marketplace credit cannot undo it
    assert on_screen["verdict"] == "fake" and "impossible_floor" in kinds(on_screen)
    ten = check_offer("Apple iPhone 17 ₹15,000", [])  # 15% of the reference: strong flag, not the floor rule
    assert "price_far_below" in kinds(ten) and "price_impossible" not in kinds(ten)


def test_shopping_response_carries_masked_text(client):
    b = client.post("/api/shopping-check", json={"text": "Nike shoes ₹549 call 9876543210"}).json()
    assert "9876543210" not in b["masked_text"] and "Nike" in b["masked_text"]
