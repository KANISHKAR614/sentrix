"""Phase 6B: brand + category price statistics. The listings below are SYNTHETIC test data (made up for unit tests,
not used for any reported number)."""
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ml"))
import build_price_stats as B  # noqa: E402

from app import shopping  # noqa: E402
from app.shopping import BrandStatsSource, check_offer  # noqa: E402

match = B.brand_matcher(["Puma", "Nike", "Levi's", "HP", "U.S. Polo Assn."])


def test_brand_matcher():
    assert match("PUMA") == "Puma" and match("Levis") == "Levi's" and match("U.S. Polo Assn. Kids") == "U.S. Polo Assn."
    assert match("Pumarani Textiles") == "Puma"  # prefix match: documented limitation, rows still need 30 listings
    assert match("Roadster") is None


def test_title_category_drops_accessories():
    assert B.title_category("HP 15s Laptop 12th Gen i5 16GB 512GB SSD Backlit Keyboard") == "laptop"
    assert B.title_category("HP Laptop Bag Sleeve Cover 15.6 inch") is None
    assert B.title_category("Apple iPhone 13 के लिए सिलिकॉन केस") is None
    assert B.title_category("Nike slides for men") == "slides_sandals"


def test_myntra_and_flipkart_loaders(tmp_path):
    m = tmp_path / "m.csv"
    pd.DataFrame({"price": [2999, 499, 999], "seller": ["Puma", "Puma", "Roadster"], "purl": [
        "https://www.myntra.com/sports-shoes/puma/x/1/buy", "https://www.myntra.com/flip-flops/puma/y/2/buy",
        "https://www.myntra.com/tshirts/roadster/z/3/buy"]}).to_csv(m, index=False)
    df = B.load_myntra(m, match)
    assert sorted(df.category) == ["shoes", "slides_sandals"] and set(df.brand) == {"Puma"}
    f = tmp_path / "f.csv"
    pd.DataFrame({"company": ["NIKE", "NIKE"], "name": ["Revolution Running Shoes", "Calm Slides"],
                  "price": ["₹3,295", "₹1,995"], "offer": ["10% off", ""]}).to_csv(f, index=False)
    fk = B.load_flipkart_shoes(f, match)
    assert list(fk.price) == [3295, 1995] and list(fk.category) == ["shoes", "slides_sandals"]


def _synthetic(n, brand, cat, low, high, source="myntra"):
    return pd.DataFrame({"brand": brand, "category": cat, "source": source,
                         "price": [low + (high - low) * i / (n - 1) for i in range(n)]})


def test_build_table_min_listings_and_p10():
    df = pd.concat([_synthetic(100, "Puma", "shoes", 2000, 6000), _synthetic(20, "Nike", "shoes", 3000, 9000)])
    rows = B.build_table(df, min_n=30)
    assert [(r["brand"], r["category"]) for r in rows] == [("Puma", "shoes")]  # Nike has only 20 listings
    r = rows[0]
    assert r["count"] == 100 and r["genuine_low"] == pytest.approx(2400, abs=5) and r["median"] == pytest.approx(4000, abs=5)


def test_build_table_drops_contaminated_rows():
    mixed = pd.concat([_synthetic(40, "HP", "laptop", 300, 400), _synthetic(60, "HP", "laptop", 40000, 90000)])
    dropped = []
    assert B.build_table(mixed, min_n=30, dropped=dropped) == [] and dropped[0]["brand"] == "HP"


def test_newer_lower_cross_check_wins():
    df = pd.concat([_synthetic(100, "Puma", "shoes", 2000, 6000), _synthetic(40, "Puma", "shoes", 1500, 4000, "flipkart")])
    r = B.build_table(df, min_n=30)[0]
    assert r["source_id"] == "flipkart" and r["genuine_low"] < 2000 and r["cross_check"]["count"] == 40


@pytest.fixture
def fake_stats(monkeypatch):
    monkeypatch.setattr(shopping, "brand_stats", lambda: {"rows": [
        {"brand": "Puma", "category": "shoes", "genuine_low": 2000, "source": "Synthetic test table", "checked_on": "2023-05"}]})


def test_check_uses_brand_stats(fake_stats):
    r = check_offer("Puma running shoes only ₹549", [])
    assert r["reference"]["kind"] == "brand_stats" and r["reference"]["label"] == "Puma shoes"
    # under 35% of the genuine low: "Likely fake offer" on its own (design change, 2026-10-25)
    assert {a["kind"] for a in r["adjustments"]} == {"price_far_below_usual", "stats_floor"} and r["main"] == "price_usual"
    assert r["verdict"] == "fake" and r["score"] == 60
    mid = check_offer("Puma running shoes ₹899", [])  # 45% of the genuine low: still "Be careful"
    assert {a["kind"] for a in mid["adjustments"]} == {"price_far_below_usual"} and mid["verdict"] == "careful"
    assert check_offer("Puma running shoes ₹1,299", [])["verdict"] == "ok"   # 65% of the genuine low: not flagged
    assert check_offer("Puma running shoes ₹149", [])["verdict"] == "fake"   # under 10%: impossible
    assert check_offer("Puma slides ₹549", [])["reference"] is None         # no row for slides in this table


def test_hand_verified_product_beats_stats(fake_stats):
    assert check_offer("Apple iPhone 17 ₹2,999", [])["reference"]["kind"] == "product"
    assert BrandStatsSource().lookup("x", None, "shoes") is None
