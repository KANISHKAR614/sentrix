"""Rules for links the URL model cannot judge.

* Shortener (editable list): the destination is hidden. The URL model was trained on data where almost every
  shortener link is phishing (an artefact of how the data was collected), so its score is ignored for these links;
  a shortener alone is "Suspicious" (final score at least SHORTENER_FLOOR).
* wa.me: opens a WhatsApp chat with a number. Evidence by itself; a red flag when the message claims to be a
  bank / telecom / government office / known brand and asks you to message that number.
Nothing is ever fetched or expanded.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .brands import registered_domain

APP_DIR = Path(__file__).resolve().parent
LOCAL_FILE = APP_DIR.parent / "data" / "shorteners.json"
DEFAULT_FILE = APP_DIR / "shorteners.default.json"


@lru_cache(maxsize=1)
def _lists() -> tuple[frozenset[str], frozenset[str]]:
    data = json.loads((LOCAL_FILE if LOCAL_FILE.exists() else DEFAULT_FILE).read_text(encoding="utf-8"))
    return (frozenset(d.lower() for d in data.get("domains", [])),
            frozenset(d.lower() for d in data.get("chat_domains", [])))


def is_shortener(host: str) -> bool:
    return bool(host) and registered_domain(host)[0] in _lists()[0]


def is_chat_link(host: str) -> bool:
    return bool(host) and registered_domain(host)[0] in _lists()[1]
