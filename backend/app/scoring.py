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

WEIGHTS = {"url_risk_max": URL_RISK_MAX, "official_link": OFFICIAL_LINK, "brand_mismatch": BRAND_MISMATCH,
           "sender_dlt": SENDER_DLT, "sender_mobile_claim": SENDER_MOBILE_CLAIM}


def url_risk_points(u: float) -> float:
    """0 at or below 50%, rising linearly to URL_RISK_MAX at 100%."""
    return round(URL_RISK_MAX * max(0.0, u - 0.5) / 0.5, 1)


def combine(base: float, base_source: str, risky_url: dict | None, link_check: dict | None,
            sender_type: str | None, sender_claim: str | None, sender_shown: str = "") -> dict:
    """base: probability 0-1. risky_url: {"url", "probability"} of the riskiest non-official link (or None).
    Returns the breakdown; 'final' is a probability 0-1."""
    adj: list[dict] = []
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
    raw = base * 100 + sum(a["points"] for a in adj)
    final = min(100.0, max(0.0, raw))
    return {"rule": "combined", "base": round(base, 4), "base_source": base_source, "adjustments": adj,
            "final": round(final / 100, 4), "clipped": raw != final}
