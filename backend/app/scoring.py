"""Transparent combined score (replaces final = max(message, url)).

Start from the message probability (for a URL-only input: the URL model probability), add fixed, documented
adjustments in percentage points, clip to 0-100. The weights were fixed before any measurement and are not tuned
on test data (see README "How the score is combined").
"""
from __future__ import annotations

# percentage points
URL_RISK_MAX = 40        # + up to 40 for the riskiest link that is NOT on a known official domain (only above 50%)
OFFICIAL_LINK = -25      # a named brand and every link on that brand's official domain
BRAND_MISMATCH = 30      # a named brand but a link to some other domain
SENDER_DLT = -10         # sent from an Indian DLT business header (AX-HDFCBK)
SENDER_MOBILE_CLAIM = 20  # a personal mobile number claiming to be a bank / telecom / government
SHORTENER_FLOOR = 50     # a shortened link hides its destination: at least "Suspicious"; the URL model's score is ignored
SHORTENER_WORD = 25      # + a suspicious word (kyc, login ...) in the shortened link itself
WHATSAPP_CLAIM = 25      # claims to be a bank / telecom / government / brand and asks you to message a wa.me number

WEIGHTS = {"url_risk_max": URL_RISK_MAX, "official_link": OFFICIAL_LINK, "brand_mismatch": BRAND_MISMATCH,
           "sender_dlt": SENDER_DLT, "sender_mobile_claim": SENDER_MOBILE_CLAIM,
           "shortener_floor": SHORTENER_FLOOR, "shortener_word": SHORTENER_WORD, "whatsapp_claim": WHATSAPP_CLAIM}


def url_risk_points(u: float) -> float:
    """0 at or below 50%, rising linearly to URL_RISK_MAX at 100%."""
    return round(URL_RISK_MAX * max(0.0, u - 0.5) / 0.5, 1)


def combine(base: float, base_source: str, risky_url: dict | None, link_check: dict | None,
            sender_type: str | None, sender_claim: str | None, sender_shown: str = "",
            shortener: dict | None = None, whatsapp_claim: bool = False) -> dict:
    """base: probability 0-1. risky_url: {"url", "probability"} of the riskiest non-official link (or None).
    shortener: {"url", "word": bool} for the first shortened link, or None. A URL-only shortener input starts at the
    floor (the model is ignored); a message with one gets the floor at the end.
    Returns the breakdown; 'final' is a probability 0-1."""
    adj: list[dict] = []
    if shortener and base_source == "url":
        base, base_source = SHORTENER_FLOOR / 100, "shortener"
    if risky_url and base_source == "message":
        pts = url_risk_points(risky_url["probability"])
        if pts:
            adj.append({"kind": "url_risk", "points": pts,
                        "params": {"url": risky_url["url"], "pct": str(round(risky_url["probability"] * 100))}})
    if link_check and link_check["status"] == "official":
        adj.append({"kind": "official_link", "points": OFFICIAL_LINK,
                    "params": {"brand": link_check["brand"], "domain": link_check["domain"]}})
    elif link_check and link_check["status"] == "mismatch":
        adj.append({"kind": "brand_mismatch", "points": BRAND_MISMATCH,
                    "params": {"brand": link_check["brand"], "domain": link_check["domain"]}})
    if sender_type == "dlt":
        adj.append({"kind": "sender_dlt", "points": SENDER_DLT, "params": {"sender": sender_shown}})
    elif sender_type == "mobile" and sender_claim:
        adj.append({"kind": "sender_mobile", "points": SENDER_MOBILE_CLAIM,
                    "params": {"sender": sender_shown, "category": sender_claim}})
    if whatsapp_claim:
        adj.append({"kind": "whatsapp_claim", "points": WHATSAPP_CLAIM, "params": {}})
    if shortener and shortener["word"]:
        adj.append({"kind": "shortener_word", "points": SHORTENER_WORD, "params": {}})
    raw = base * 100 + sum(a["points"] for a in adj)
    if shortener and base_source != "shortener" and raw < SHORTENER_FLOOR:
        adj.append({"kind": "shortener_floor", "points": round(SHORTENER_FLOOR - raw, 1), "params": {}})
        raw = SHORTENER_FLOOR
    final = min(100.0, max(0.0, raw))
    return {"rule": "combined", "base": round(base, 4), "base_source": base_source, "adjustments": adj,
            "final": round(final / 100, 4), "clipped": raw != final}
