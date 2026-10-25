"""Phase 6B: brand + category price statistics from public Indian e-commerce listings.

For every (well-known brand, category) with at least MIN_LISTINGS listings: count, median, 10th percentile ("genuine
low": 90% of genuine listings sell at or above it), 25th percentile and the source. The Shopping Scam Check flags a
well-known brand item priced under half of its genuine low (and under 10% as impossible).

Sources (download yourself into data/kaggle_prices/, git-ignored):
  * Myntra Products Dataset (ronakbokaria, Kaggle, CC0), myntra202305041052.csv, scraped 2023-05-04
      brand = `seller`, category = the URL slug (sports-shoes, flip-flops, watches ...), price = selling price
  * Amazon India Products 2023 (asaniczka, Kaggle, ODC-By), amz_in_total_products_data_processed.csv
      category names are mostly Hindi and noisy, so brand = start of the title, category = title keywords,
      accessories ("case for", "compatible with", "strap" ...) are dropped
  * Flipkart Shoes Dataset (maheswarmahapatra, Kaggle, MIT), filename.csv / flipkart_shoes.csv, 2025
      small; used as a newer cross-check: when it has >= MIN_LISTINGS rows for a brand, the lower 10th percentile wins
Only aggregated numbers are written (no listing text): data/brand_price_stats.json and app/brand_price_stats.default.json.

Usage: python ml/build_price_stats.py [--dir data/kaggle_prices]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
MIN_LISTINGS = 30
PRICE_MIN, PRICE_MAX = 50, 5_000_000
# Amazon India titles are noisy (third-party accessories named after the brand), so only big-ticket categories where
# accessories rarely share the keywords are used from it
AMAZON_CATEGORIES = {"laptop", "tv", "home_appliance", "kitchen"}
# a 10th percentile far below the median means cheap unrelated items got mixed in: the row is dropped, not used
MIN_P10_TO_MEDIAN = 0.15

SOURCES = {
    "myntra": {"name": "Myntra Products Dataset (Kaggle, CC0)", "date": "2023-05",
               "url": "https://www.kaggle.com/datasets/ronakbokaria/myntra-products-dataset"},
    "amazon": {"name": "Amazon India Products 2023 (Kaggle, ODC-By, asaniczka)", "date": "2023",
               "url": "https://www.kaggle.com/datasets/asaniczka/amazon-india-products-2023-1-5m-products"},
    "flipkart": {"name": "Flipkart Shoes Dataset (Kaggle, MIT)", "date": "2025",
                 "url": "https://www.kaggle.com/datasets/maheswarmahapatra/flipkart-shoes-dataset"},
}

# Myntra URL slug -> Shopping Scam Check category (only slugs with comparable items; socks, innerwear etc. left out)
MYNTRA_SLUGS = {
    "shoes": ["sports-shoes", "casual-shoes", "formal-shoes", "boots"],
    "slides_sandals": ["flip-flops", "sandals", "sports-sandals"],
    "clothing": ["tshirts", "shirts", "jeans", "trousers", "track-pants", "sweatshirts", "jackets", "dresses", "tops",
                 "kurtas", "shorts", "tracksuits", "sweaters"],
    "bag": ["backpacks", "handbags", "trolley-bag", "laptop-bag", "duffel-bag", "messenger-bag"],
    "watch": ["watches"],
    "smartwatch": ["smart-watches"],
    "sunglasses": ["sunglasses"],
    "perfume": ["perfume-and-body-mist"],
    "earbuds": ["headphones"],
}
SLUG_TO_CAT = {s: c for c, slugs in MYNTRA_SLUGS.items() for s in slugs}

# Amazon: category from the title (first match wins; accessories are removed before this)
TITLE_CATS = [
    ("smartwatch", r"smart\s*watch|fitness band|smartband|स्मार्टवॉच|स्मार्ट वॉच"),
    ("earbuds", r"\bearbuds?\b|\btws\b|earphones?|headphones?|neckband|airpods|ईयरबड्स|हेडफ़ोन|इयरफ़ोन|नेकबैंड"),
    ("laptop", r"\blaptop\b|notebook pc|macbook|लैपटॉप"),
    ("tablet", r"\btablet\b|\bipad\b|टैबलेट"),
    ("tv", r"\b(?:smart|led|qled|oled|4k)\s+(?:google\s+|android\s+)?tv\b|television|टीवी|टेलीविज़न"),
    # smartphones are left out: in this file most "<brand> iPhone/Galaxy ..." titles are third-party accessories, and
    # the hand-verified list covers current phones
    ("kitchen", r"mixer grinder|pressure cooker|air fryer|induction cooktop|electric kettle|मिक्सर ग्राइंडर|प्रेशर कुकर|एयर फ्रायर"),
    ("home_appliance", r"refrigerator|washing machine|ceiling fan|air conditioner|\bsplit ac\b|air cooler|रेफ्रिजरेटर|वॉशिंग मशीन|सीलिंग फैन"),
    ("slides_sandals", r"\bslides?\b|flip[\s-]?flops?|sandals?|slippers?"),
    ("shoes", r"\bshoes?\b|sneakers?"),
    ("watch", r"\bwatch\b"),
]
ACCESSORY = re.compile(
    r"\b(?:case|cover|covers|protector|tempered|screen guard|glass|strap|straps|band for|charger|cable|adapter|adaptor|"
    r"skin|sleeve|stand|holder|replacement|refill|"
    r"battery|cartridge|toner|ink|remote|mount|bracket|keyboard|mouse|pouch|lens guard|socks|laces|insoles?)\b", re.I)


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def brand_matcher(majors: list[str]):
    """seller/title -> canonical major brand, or None. 'ADIDAS Originals' -> Adidas, 'Levis' -> Levi's."""
    keys = sorted(((norm(b), b) for b in majors), key=lambda x: -len(x[0]))

    def match(s: str) -> str | None:
        n = norm(s)
        return next((b for k, b in keys if k and n.startswith(k)), None)
    return match


def load_myntra(path: Path, match, chunksize: int = 200_000) -> pd.DataFrame:
    parts = []
    for ch in pd.read_csv(path, usecols=["price", "seller", "purl"], chunksize=chunksize):
        ch["category"] = ch["purl"].astype(str).str.extract(r"myntra\.com/([^/]+)/")[0].map(SLUG_TO_CAT)
        ch = ch.dropna(subset=["category"])
        ch["brand"] = ch["seller"].map(match)
        parts.append(ch.dropna(subset=["brand"])[["brand", "category", "price"]])
    df = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(columns=["brand", "category", "price"])
    df["source"] = "myntra"
    return df


FOR_DEVICE = re.compile(r"\b(?:compatible with|for (?:iphone|samsung|apple|oneplus|macbook|ipad|galaxy|laptops?|tv|watch))\b"
                        r"|के लिए|संगत|कवर|केस|केबल|चार्जर|स्टैंड", re.I)  # the file is largely machine-translated to Hindi


def title_category(title: str) -> str | None:
    """Accessories are dropped: an accessory word among the first 8 words ("Apple iPhone 15 Silicone Case ..."), or
    "compatible with / for iPhone" anywhere. Later words are product features ("... Backlit Keyboard")."""
    if ACCESSORY.search(" ".join(title.split()[:8])) or FOR_DEVICE.search(title):
        return None
    return next((c for c, rx in TITLE_CATS if re.search(rx, title, re.I)), None)


def load_amazon(path: Path, match, chunksize: int = 200_000) -> pd.DataFrame:
    parts = []
    for ch in pd.read_csv(path, usecols=["title", "price"], chunksize=chunksize):
        t = ch["title"].astype(str)
        ch = ch[t.str.match(r"^[A-Za-z]")]  # brand comes first in Latin-script titles
        ch = ch.assign(brand=ch["title"].map(match))
        ch = ch.dropna(subset=["brand"])
        ch = ch.assign(category=ch["title"].map(title_category)).dropna(subset=["category"])
        parts.append(ch[ch["category"].isin(AMAZON_CATEGORIES)][["brand", "category", "price"]])
    df = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(columns=["brand", "category", "price"])
    df["source"] = "amazon"
    return df


def load_flipkart_shoes(path: Path, match) -> pd.DataFrame:
    df = pd.read_csv(path)
    df["price"] = pd.to_numeric(df["price"].astype(str).str.replace(r"[^\d.]", "", regex=True), errors="coerce")
    df["brand"] = df["company"].map(match)
    df["category"] = df["name"].astype(str).map(lambda n: "slides_sandals" if re.search(
        r"slides?|flip[\s-]?flops?|sandals?|slippers?", n, re.I) else "shoes")
    df = df.dropna(subset=["brand"])[["brand", "category", "price"]]
    df["source"] = "flipkart"
    return df


def stats(prices: pd.Series) -> dict:
    p = prices.to_numpy(dtype=float)
    return {"n": int(len(p)), "median": float(np.median(p)), "p10": float(np.percentile(p, 10)),
            "p25": float(np.percentile(p, 25)), "min": float(p.min())}


def build_table(df: pd.DataFrame, min_n: int = MIN_LISTINGS, dropped: list | None = None) -> list[dict]:
    df = df[(df["price"] >= PRICE_MIN) & (df["price"] <= PRICE_MAX)]
    rows = []
    main = df[df["source"] != "flipkart"]
    for (brand, cat), g in main.groupby(["brand", "category"]):
        by_src = {s: gg["price"] for s, gg in g.groupby("source")}
        src = max(by_src, key=lambda s: len(by_src[s]))  # the source with most listings for this pair
        if len(by_src[src]) < min_n:
            continue
        st = stats(by_src[src])
        if st["p10"] < MIN_P10_TO_MEDIAN * st["median"]:
            if dropped is not None:
                dropped.append({"brand": brand, "category": cat, "source_id": src, "count": st["n"],
                                "reason": "10th percentile under 15% of the median (mixed-in cheap items)"})
            continue
        row = {"brand": brand, "category": cat, "count": st["n"], "median": round(st["median"]),
               "genuine_low": round(st["p10"]), "p25": round(st["p25"]), "source_id": src,
               "source": SOURCES[src]["name"], "checked_on": SOURCES[src]["date"]}
        fk = df[(df["source"] == "flipkart") & (df["brand"] == brand) & (df["category"] == cat)]["price"]
        if len(fk) >= min_n:
            f = stats(fk)
            row["cross_check"] = {"source": SOURCES["flipkart"]["name"], "count": f["n"], "p10": round(f["p10"])}
            if f["p10"] < st["p10"]:  # the newer, lower floor wins (cautious)
                row.update(genuine_low=round(f["p10"]), source=SOURCES["flipkart"]["name"],
                           checked_on=SOURCES["flipkart"]["date"], source_id="flipkart")
        rows.append(row)
    return sorted(rows, key=lambda r: (r["brand"], r["category"]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=ROOT / "data" / "kaggle_prices")
    args = ap.parse_args()
    ref = json.loads((ROOT / "app" / "reference_prices.default.json").read_text(encoding="utf-8"))
    match = brand_matcher(ref["major_brands"])
    frames, used = [], []
    for name, loader, files in [("myntra", load_myntra, ["myntra202305041052.csv"]),
                                ("amazon", load_amazon, ["amz_in_total_products_data_processed.csv"]),
                                ("flipkart", load_flipkart_shoes, ["flipkart_shoes.csv", "filename.csv"])]:
        path = next((args.dir / f for f in files if (args.dir / f).exists()), None)
        if path is None:
            print(f"missing {name}: {files[0]}")
            continue
        df = loader(path, match)
        print(f"{name}: {len(df):,} listings of well-known brands in known categories")
        frames.append(df)
        used.append({**SOURCES[name], "id": name, "listings_used": int(len(df))})
    if not frames:
        sys.exit("no dataset found")
    dropped: list[dict] = []
    rows = build_table(pd.concat(frames, ignore_index=True), dropped=dropped)
    out = {"_about": "Aggregated prices of well-known brands per category from public Kaggle listings (no listing "
                     "text). genuine_low = 10th percentile of selling prices. Built by ml/build_price_stats.py.",
           "built_on": date.today().isoformat(), "min_listings": MIN_LISTINGS, "sources": used, "rows": rows, "dropped": dropped}
    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    for p in (ROOT / "data" / "brand_price_stats.json", ROOT / "app" / "brand_price_stats.default.json"):
        p.write_text(text, encoding="utf-8")
    print(f"{len(rows)} (brand, category) rows written")


if __name__ == "__main__":
    main()
