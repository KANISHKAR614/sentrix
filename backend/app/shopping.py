"""Phase 6: Shopping Scam Check (prototype, rule-based, not yet evaluated).

Reads an online-shopping offer (OCR text of a screenshot, pasted ad text and/or a shop link) and adds up fixed,
documented points. The weights below were fixed BEFORE testing. Real marketplaces routinely show 80-90% off, countdown
timers and very cheap lesser-known brands, so none of those count on their own: the strong signal is a well-known
brand at an impossible price, especially together with payment red flags.

Reference prices come from a chain of sources (first match wins), so a data-driven table can be added later:
  1. hand-verified products  (data/reference_prices.json, official brand stores, with source + date)
  2. brand + category statistics  (data/brand_price_stats.json, Phase 6B, if present)
Nothing is stored; the caller masks anything it keeps.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from .brands import official_owner
from .features import find_urls, mask_text

APP_DIR = Path(__file__).resolve().parent
DATA_DIR = APP_DIR.parent / "data"

# ---------------------------------------------------------------------------------------------- weights (points)
PRICE_FAR_BELOW = 45     # well-known brand at < 30% of its genuine low price
PRICE_BELOW = 25         # ... at 30-60%
PRICE_IMPOSSIBLE = 60    # ... at < 10%: "Likely fake offer" on its own (also a floor: the total is at least FAKE_AT)
STATS_FAR_BELOW = 45     # brand + category statistics (6B): < 50% of the genuine low (10th percentile) price
# design change 2026-10-25 (author's decision, made before measuring): a well-known brand item under 35% of its genuine
# low is "Likely fake offer" on its own (total at least FAKE_AT) - e.g. Puma shoes (genuine low ₹2,199) for ₹549
STATS_FAKE_RATIO = 0.35
URGENCY = 10             # "only 2 left", "today only" (a countdown timer alone counts 0: marketplaces show them)
PAYMENT_EACH = 15        # UPI only / pay in advance / no Cash on Delivery ...
PAYMENT_CAP = 30         # ... at most this much together
PERSONAL_PAYEE = 20      # pay to a personal number or UPI ID
DM_TO_ORDER = 15         # "DM / WhatsApp to order", wa.me link
PRICE_AND_PAYMENT = 15   # extra when an impossible brand price comes with any payment red flag
LINK_MAX = 25            # risky shop link (URL model above 50%, look-alike brand domain, shortener, no HTTPS)
OFFICIAL_LINK = -30      # every link on a verified official marketplace / brand domain
MARKETPLACE_SCREEN = -15  # the screenshot shows a known marketplace app but there is no link (screenshots can be faked)
FAKE_AT, CAREFUL_AT = 60, 30
FAR_RATIO, LOW_RATIO = 0.30, 0.60
IMPOSSIBLE_RATIO = 0.10
STATS_FAR_RATIO = 0.50

WEIGHTS = {"price_far_below": PRICE_FAR_BELOW, "price_below": PRICE_BELOW, "price_impossible": PRICE_IMPOSSIBLE,
           "stats_far_below": STATS_FAR_BELOW, "stats_fake_ratio": STATS_FAKE_RATIO, "urgency": URGENCY,
           "payment_each": PAYMENT_EACH, "payment_cap": PAYMENT_CAP, "personal_payee": PERSONAL_PAYEE,
           "dm_to_order": DM_TO_ORDER, "price_and_payment": PRICE_AND_PAYMENT, "link_max": LINK_MAX,
           "official_link": OFFICIAL_LINK, "marketplace_screen": MARKETPLACE_SCREEN,
           "fake_at": FAKE_AT, "careful_at": CAREFUL_AT}

# ---------------------------------------------------------------------------------------------- wording rules
def _rx(*words: str) -> re.Pattern:
    return re.compile("|".join(f"(?:{w})" for w in words), re.I)


PAYMENT_FLAGS = {
    "upi_only": _rx(r"\bupi\s+only\b", r"only\s+upi", r"pay(?:ment)?\s+(?:only\s+)?(?:by|via|through)\s+upi\s+only"),
    "advance": _rx(r"\b(?:pay|payment)\s+(?:in\s+)?advance", r"advance\s+payment", r"full\s+payment\s+before",
                   r"prepaid\s+only", r"pay\s+first", r"booking\s+amount"),
    "no_cod": _rx(r"\bno\s+(?:cod|cash\s+on\s+delivery)\b", r"cod\s+(?:not\s+available|unavailable)",
                  r"cash\s+on\s+delivery\s+(?:is\s+)?not\s+available"),
}
UPI_ID = re.compile(r"\b[\w.\-]{2,40}@(?:ok(?:axis|sbi|icici|hdfcbank)|ybl|ibl|axl|paytm|upi|apl|axisbank|icici|sbi|"
                    r"hdfcbank|kotak|airtel|jio|fam|freecharge|waaxis|wahdfcbank|wasbi|naviaxis|superyes)\b", re.I)
PAY_TO_NUMBER = re.compile(r"(?:pay|send|transfer|gpay|phonepe|paytm)\b[^\n]{0,30}?(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}", re.I)
DM_ORDER = _rx(r"\bdm\s+(?:to|for|me)\b", r"\bdm\s+now\b", r"whats\s?app\s+(?:to|for|me|now|us)\b",
               r"(?:message|msg|inbox)\s+(?:me\s+)?(?:to|for)\s+order", r"order\s+(?:on|via|through)\s+whats\s?app",
               r"\bwa\.me/")
URGENCY_RX = _rx(r"only\s+\d+\s+(?:left|pieces?|pcs|items?)", r"today\s+only", r"limited\s+stock", r"hurry\b",
                 r"last\s+(?:few|\d+)\s+(?:pieces?|items?|left)", r"offer\s+ends\s+today", r"stock\s+khatam")
COUNTDOWN_RX = _rx(r"(?:sale|offer|deal)\s+ends\s+in", r"ends\s+in\s+\d")
MARKETPLACE_UI = {
    "Amazon": _rx(r"amazon'?s\s+choice", r"visit\s+the\s+.{1,40}\s+store", r"join\s+prime", r"search\s+or\s+ask\s+a\s+question",
                  r"home\s+you\s+(?:wallet\s+)?cart"),
    "Flipkart": _rx(r"flipkart\s+assured", r"search\s+in\s+flipkart", r"\bflipkart\b"),
    "Myntra": _rx(r"search\s+in\s+myntra", r"\bmyntra\b", r"house\s+of\s+brands"),
    "Meesho": _rx(r"\bmeesho\b", r"add\s+delivery\s+location\s+to\s+get\s+extra\s+discount"),
}


# ---------------------------------------------------------------------------------------------- prices
# ₹ is often read by OCR as F, £, €, $, * or % (seen on real screenshots); a symbol glued to the digits counts as ₹
_CUR = r"(?:₹|rs\.?|inr|[F£€$*%])"
_NUM = r"\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?"
PRICE_RX = re.compile(rf"(?P<cur>{_CUR})\s?(?P<num>{_NUM})\s?(?P<k>k|l|lakh|lakhs)?\b(?P<dash>\s?/-)?"
                      rf"|(?<![\w.,])(?P<num2>{_NUM})\s?(?P<dash2>/-)", re.I)
MRP_RX = re.compile(rf"m\.?\s?r\.?\s?p\.?\s*[:.]?\s*(?:{_CUR})?\s?(?P<num>{_NUM})", re.I)
OFF_RX = re.compile(r"(?P<pct>\d{1,2})\s?%\s?(?:off|discount)|[↓v-](?P<pct2>\d{1,2})\s?%", re.I)


def _to_number(num: str, k: str | None = None) -> float | None:
    try:
        v = float(num.replace(",", ""))
    except ValueError:
        return None
    k = (k or "").lower()
    if k == "k":
        v *= 1_000
    elif k in ("l", "lakh", "lakhs"):
        v *= 100_000
    return v


def find_prices(text: str) -> list[float]:
    """Every price-looking amount, in reading order: ₹2,999 · Rs. 2999 · 2,999/- · 2.9k (with a currency) · OCR's F400."""
    out = []
    for m in PRICE_RX.finditer(text):
        if m.group("num2"):
            v = _to_number(m.group("num2"))
        else:
            cur = m.group("cur")
            if cur in "%" and not m.group("dash") and len(m.group("num")) < 3:
                continue  # "50%" style text, not a price
            v = _to_number(m.group("num"), m.group("k"))
        if v is not None and 10 <= v <= 10_000_000:
            out.append(v)
    return out


def parse_price(text: str) -> float | None:
    """'₹2,999', 'Rs. 2999', '2,999/-', '2.9k' -> 2999 / 2999 / 2999 / 2900 (first price in the text)."""
    p = find_prices(text)
    return p[0] if p else None


@dataclass
class PriceRead:
    price: float | None
    mrp: float | None
    discount_pct: int | None
    unclear: bool = False


def read_price(text: str) -> PriceRead:
    """The selling price, MRP and % off of an offer. With a discount, the pair (MRP, price) that agrees with it wins,
    which also undoes OCR reading '₹299' as '2299'. When nothing is consistent the price is reported unclear."""
    flat = re.sub(r"\s+", " ", text)
    offs = [int(m.group("pct") or m.group("pct2")) for m in OFF_RX.finditer(flat)]
    disc = next((d for d in offs if 5 <= d <= 99), None)
    mrp_m = MRP_RX.search(flat)
    mrp = _to_number(mrp_m.group("num")) if mrp_m else None
    if mrp is not None and mrp < 10:  # OCR broke the number ("€3;63,990")
        mrp = None
    prices = find_prices(flat)
    # bare 3-6 digit numbers next to a discount (OCR often drops the ₹ entirely: "82% 2199 F400")
    bare = [float(x.replace(",", "")) for x in re.findall(r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d{3,6})(?![\w%])", flat)]
    cands = list(dict.fromkeys(prices + bare))
    if disc:
        def variants(v: float):  # '2299' may be '₹299' with ₹ read as 2
            s = str(int(v))
            return [(v, 0)] + ([(float(s[1:]), 1)] if s.startswith("2") and len(s) >= 3 else [])
        best = None
        for a in ([mrp] if mrp else cands):
            for b in cands:
                for bv, guessed in variants(b):
                    if not a or bv >= a:
                        continue
                    err = abs(round(100 * (1 - bv / a)) - disc)
                    if err <= (1 if guessed else 3) and (best is None or (err, guessed) < best[0]):
                        best = ((err, guessed), a, bv)
        if best:
            return PriceRead(best[2], best[1], disc)
    if mrp:
        lower = [p for p in prices if p < mrp]
        return PriceRead(lower[0] if lower else None, mrp, disc, unclear=not lower)
    if prices:
        return PriceRead(prices[0], None, disc)
    return PriceRead(None, None, disc, unclear=bool(bare))


# ---------------------------------------------------------------------------------------------- reference data
def _load_json(name: str) -> dict | None:
    for path in (DATA_DIR / name, APP_DIR / name.replace(".json", ".default.json")):
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    return None


@lru_cache(maxsize=1)
def reference_data() -> dict:
    d = _load_json("reference_prices.json") or {"products": [], "categories": [], "major_brands": []}
    for p in d["products"]:
        p["_rx"] = re.compile("|".join(f"(?:{m})" for m in p["match"]), re.I)
    for c in d["categories"]:
        c["_rx"] = re.compile("|".join(f"(?:{k})" for k in c["keywords"]), re.I)
    d["_brand_rx"] = [(b, re.compile(r"(?<![A-Za-z])" + re.escape(b).replace(r"\ ", r"\s*") + r"(?![A-Za-z])", re.I))
                      for b in d.get("major_brands", [])]
    return d


@lru_cache(maxsize=1)
def brand_stats() -> dict | None:
    return _load_json("brand_price_stats.json")


@lru_cache(maxsize=1)
def marketplace_ids() -> frozenset[str]:
    d = _load_json("official_domains.json") or {"brands": []}
    return frozenset(b["id"] for b in d["brands"] if b.get("marketplace"))


def find_product(text: str) -> dict | None:
    return next((p for p in reference_data()["products"] if p["_rx"].search(text)), None)


def find_brand(text: str) -> str | None:
    hits = [(m.start(), b) for b, rx in reference_data()["_brand_rx"] if (m := rx.search(text))]
    return min(hits)[1] if hits else None


def find_category(text: str) -> str | None:
    hits = [(m.start(), i, c["id"]) for i, c in enumerate(reference_data()["categories"]) if (m := c["_rx"].search(text))]
    return min(hits)[2] if hits else None


class HandVerifiedSource:
    """Specific products from reference_prices.json (official brand stores)."""
    kind = "product"

    def lookup(self, text: str, brand: str | None, category: str | None) -> dict | None:
        p = find_product(text)
        if not p:
            return None
        return {"kind": self.kind, "label": p["name"], "brand": p["brand"], "category": p["category"],
                "genuine_low": p["genuine_low"], "source": p["source"], "checked_on": p["checked_on"]}


class BrandStatsSource:
    """(brand, category) statistics from data/brand_price_stats.json (Phase 6B); absent until that file exists."""
    kind = "brand_stats"

    def lookup(self, text: str, brand: str | None, category: str | None) -> dict | None:
        stats = brand_stats()
        if not stats or not brand or not category:
            return None
        row = next((r for r in stats.get("rows", []) if r["brand"].lower() == brand.lower()
                    and r["category"] == category), None)
        if not row:
            return None
        names = {c["id"]: c["name"] for c in reference_data()["categories"]}
        label = f"{row['brand']} {names.get(category, category).split(' / ')[0].lower()}"
        return {"kind": self.kind, "label": label, "brand": row["brand"], "category": category,
                "genuine_low": row["genuine_low"], "source": row["source"], "checked_on": row["checked_on"]}


SOURCES = [HandVerifiedSource(), BrandStatsSource()]


def reference_for(text: str, brand: str | None, category: str | None) -> dict | None:
    for src in SOURCES:
        ref = src.lookup(text, brand, category)
        if ref:
            return ref
    return None


# ---------------------------------------------------------------------------------------------- the check
def _link_points(urls: list[dict], brand: str | None) -> tuple[float, list[dict]]:
    pts, notes = 0.0, []
    for u in urls:
        p = 0.0
        if u.get("shortener"):
            p = max(p, 10)
            notes.append({"kind": "link_shortener", "params": {"url": u["url"]}})
        elif not u.get("chat_link") and not official_owner(u["domain"] or ""):
            if u["probability"] > 0.5:
                p = max(p, round(LINK_MAX * (u["probability"] - 0.5) / 0.5, 1))
                notes.append({"kind": "link_risky", "params": {"url": u["url"], "pct": str(round(u["probability"] * 100))}})
            if brand and re.sub(r"[^a-z]", "", brand.lower()) in re.sub(r"[^a-z]", "", (u["domain"] or "").lower()):
                p = LINK_MAX
                notes.append({"kind": "link_lookalike", "params": {"brand": brand, "domain": u["domain"]}})
            if not u["features"].get("uses_https") and u["url"].lower().startswith("http://"):
                p = max(p, 10)
                notes.append({"kind": "link_no_https", "params": {"url": u["url"]}})
        pts = max(pts, p)
    return min(pts, LINK_MAX), notes


def check_offer(text: str, url_results: list[dict]) -> dict:
    """text: the offer text (OCR or pasted). url_results: analyze_url() output for every link in it (and the shop link).
    Returns codes and numbers only; the UI renders the sentences in the user's language."""
    flat = re.sub(r"\s+", " ", text)
    pr = read_price(flat)
    product = find_product(flat)
    brand = product["brand"] if product else find_brand(flat)
    category = product["category"] if product else find_category(flat)
    ref = reference_for(flat, brand, category)
    adj: list[dict] = []
    info: list[dict] = []

    ratio = None
    price_flag = False
    fake_tier = False
    if ref and pr.price and not pr.unclear:
        ratio = pr.price / ref["genuine_low"]
        if ratio < IMPOSSIBLE_RATIO:
            adj.append({"kind": "price_impossible", "points": PRICE_IMPOSSIBLE})
        elif ref["kind"] == "brand_stats":
            if ratio < STATS_FAR_RATIO:
                adj.append({"kind": "price_far_below_usual", "points": STATS_FAR_BELOW})
            fake_tier = ratio < STATS_FAKE_RATIO
        elif ratio < FAR_RATIO:
            adj.append({"kind": "price_far_below", "points": PRICE_FAR_BELOW})
        elif ratio < LOW_RATIO:
            adj.append({"kind": "price_below", "points": PRICE_BELOW})
        price_flag = bool(adj)

    pay = [k for k, rx in PAYMENT_FLAGS.items() if rx.search(flat)]
    if pay:
        adj.append({"kind": "payment", "points": min(PAYMENT_CAP, PAYMENT_EACH * len(pay)), "params": {"flags": ",".join(pay)}})
    upi = UPI_ID.search(flat)
    if upi or PAY_TO_NUMBER.search(flat):
        adj.append({"kind": "personal_payee", "points": PERSONAL_PAYEE,
                    "params": {"payee": mask_text(upi.group(0)) if upi else ""}})
    dm = bool(DM_ORDER.search(flat)) or any(u.get("chat_link") for u in url_results)
    if dm:
        adj.append({"kind": "dm_to_order", "points": DM_TO_ORDER})
    payment_any = bool(pay or upi or PAY_TO_NUMBER.search(flat) or dm)
    if price_flag and payment_any:
        adj.append({"kind": "price_and_payment", "points": PRICE_AND_PAYMENT})
    if URGENCY_RX.search(flat):
        adj.append({"kind": "urgency", "points": URGENCY})
    if COUNTDOWN_RX.search(flat):
        info.append({"kind": "countdown"})
    if pr.discount_pct and pr.discount_pct >= 70:
        info.append({"kind": "big_discount", "params": {"pct": str(pr.discount_pct)}})
    if brand is None or ref is None:
        info.append({"kind": "no_reference"} if pr.price else {"kind": "no_price"})

    link_pts, link_notes = _link_points(url_results, brand)
    if link_pts:
        adj.append({"kind": "shop_link", "points": link_pts})
    info.extend(link_notes)
    owners = [official_owner(u["domain"] or "") for u in url_results if not u.get("chat_link")]
    marketplace = None
    if url_results and owners and all(o is not None for o in owners) and not link_pts:
        names = sorted({o.name for o in owners})
        adj.append({"kind": "official_link", "points": OFFICIAL_LINK, "params": {"site": ", ".join(names)}})
        marketplace = names[0]
    elif not url_results:
        marketplace = next((name for name, rx in MARKETPLACE_UI.items() if rx.search(flat)), None)
        if marketplace:
            adj.append({"kind": "marketplace_screen", "points": MARKETPLACE_SCREEN, "params": {"site": marketplace}})

    raw = sum(a["points"] for a in adj)
    if ratio is not None and ratio < IMPOSSIBLE_RATIO and raw < FAKE_AT:  # an impossible price is enough on its own
        adj.append({"kind": "impossible_floor", "points": round(FAKE_AT - raw, 1)})
        raw = FAKE_AT
    elif fake_tier and raw < FAKE_AT:  # far under the brand's usual sale prices: enough on its own
        adj.append({"kind": "stats_floor", "points": round(FAKE_AT - raw, 1)})
        raw = FAKE_AT
    score = max(0, min(100, raw))
    verdict = "fake" if score >= FAKE_AT else "careful" if score >= CAREFUL_AT else "ok"
    if price_flag:
        far = ratio is not None and (ratio < FAR_RATIO or (ref["kind"] == "brand_stats" and ratio < STATS_FAR_RATIO))
        main = ("price_usual" if ref["kind"] == "brand_stats" else "price_far_below") if far else "price_below"
    elif payment_any:
        main = "payment"
    elif link_pts:
        main = "link"
    else:
        main = verdict
    return {
        "verdict": verdict, "score": round(score, 1), "main": main,
        "product": product["name"] if product else None, "brand": brand, "category": category,
        "price": pr.price, "mrp": pr.mrp, "discount_pct": pr.discount_pct, "price_unclear": pr.unclear,
        "reference": ({k: ref[k] for k in ("kind", "label", "genuine_low", "source", "checked_on")} if ref else None),
        "ratio": round(ratio, 3) if ratio is not None else None,
        "marketplace": marketplace,
        "adjustments": adj, "info": info,
        "prototype": True,
    }
