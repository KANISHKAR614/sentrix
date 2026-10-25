"""Fix A: is this pasted text a copied web / shopping page rather than an SMS or e-mail?

Counts page furniture ("Add to cart", "Sold by", ratings, tab bars). Flags only when enough DISTINCT kinds appear and
a text that asks for credentials or threatens is never flagged, so a fake login page is still judged as a message.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from .features import match_rules

APP_DIR = Path(__file__).resolve().parent
LOCAL_FILE = APP_DIR.parent / "data" / "page_cues.json"
DEFAULT_FILE = APP_DIR / "page_cues.default.json"
BLOCKING_KINDS = {"credentials", "threat"}


@lru_cache(maxsize=1)
def _load() -> tuple[int, int, dict[str, tuple[int, re.Pattern]]]:
    d = json.loads((LOCAL_FILE if LOCAL_FILE.exists() else DEFAULT_FILE).read_text(encoding="utf-8"))
    cues = {k: (int(v["weight"]), re.compile("|".join(f"(?:{p})" for p in v["patterns"]), re.I))
            for k, v in d["cues"].items()}
    return int(d["min_kinds"]), int(d["min_score"]), cues


def detect_page(text: str) -> dict | None:
    """{"kind": "shopping_page", "score": n, "cues": [kind, ...]} or None."""
    min_kinds, min_score, cues = _load()
    flat = re.sub(r"\s+", " ", text)
    hit = {k: w for k, (w, pat) in cues.items() if pat.search(flat)}
    score = sum(hit.values())
    if len(hit) < min_kinds or score < min_score:
        return None
    if any(h["kind"] in BLOCKING_KINDS for h in match_rules(text)):
        return None
    return {"kind": "shopping_page", "score": score, "cues": sorted(hit)}
