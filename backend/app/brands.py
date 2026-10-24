"""Brand–domain consistency and sender checks (Indian senders).

* A message that names a known brand (Jio, SBI, India Post …) and links ONLY to that brand's official domain gets
  legitimacy evidence; one that names a brand but links elsewhere gets strong scam evidence.
* Domains are compared by REGISTERED domain using the public suffix list (tldextract, bundled offline snapshot), so
  jio.com.verify-now.xyz is verify-now.xyz, not jio.com.
* Sender: an Indian DLT header (AX-HDFCBK, JM-JIOINF-S) is legitimacy evidence; a plain mobile number claiming to be a
  bank / telecom operator / government office is scam evidence. Both are evidence, not proof: headers can be spoofed.

The brand list is data: backend/data/official_domains.json (local, editable) or app/official_domains.default.json.
"""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import tldextract

APP_DIR = Path(__file__).resolve().parent
LOCAL_FILE = APP_DIR.parent / "data" / "official_domains.json"
DEFAULT_FILE = APP_DIR / "official_domains.default.json"

# bundled public-suffix snapshot only (no network); bank.in / fin.in are RBI's 2025 zones, newer than the snapshot
_EXTRACT = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None, extra_suffixes=["bank.in", "fin.in"])
_ZW = dict.fromkeys(map(ord, "​‌‍﻿"))  # zero-width joiners differ between keyboards

DLT_RE = re.compile(r"^[A-Z]{2}-[A-Z0-9]{6}(?:-[SPTG])?$")
MOBILE_RE = re.compile(r"^(?:\+?91|0)?[6-9]\d{9}$")
# words that make a message claim to come from a bank, telecom operator or government office
CLAIM_WORDS = {
    "bank": ["bank", "kyc", "account", "debit card", "credit card", "net banking", "upi", "atm"],
    "telecom": ["sim", "recharge", "prepaid", "postpaid", "mobile number", "telecom", "trai", "5g", "4g", "data pack"],
    "government": ["income tax", "aadhaar", "aadhar", "pan card", "uidai", "police", "court", "government",
                   "customs", "electricity", "epfo", "india post", "parcel"],
}


@dataclass(frozen=True)
class Brand:
    id: str
    name: str
    category: str
    domains: tuple[str, ...]
    aliases: tuple[str, ...]
    dlt_headers: tuple[str, ...]

    def owns(self, registered: str, suffix: str) -> bool:
        return any(registered == d or (d.startswith("*.") and suffix == d[2:]) for d in self.domains)


def _norm(s: str) -> str:
    return unicodedata.normalize("NFC", s).translate(_ZW)


@lru_cache(maxsize=1)
def load_brands() -> tuple[Brand, ...]:
    path = LOCAL_FILE if LOCAL_FILE.exists() else DEFAULT_FILE
    data = json.loads(path.read_text(encoding="utf-8"))
    return tuple(Brand(b["id"], b["name"], b["category"], tuple(d.lower() for d in b["domains"]),
                       tuple(_norm(a) for a in b.get("aliases", [])), tuple(h.upper() for h in b.get("dlt_headers", [])))
                 for b in data["brands"])


def registered_domain(host: str) -> tuple[str, str]:
    """(registered domain, public suffix) – e.g. 'login.hdfc.bank.in' -> ('hdfc.bank.in', 'bank.in')."""
    r = _EXTRACT(host.lower().strip("."))
    return r.top_domain_under_public_suffix or r.suffix or host.lower(), r.suffix


def _alias_re(alias: str) -> re.Pattern:
    if alias.isascii():  # Latin: whole words, any case ("Jio" but not "Jiofi")
        return re.compile(r"(?<![A-Za-z0-9])" + re.escape(alias).replace(r"\ ", r"\s+") + r"(?![A-Za-z0-9])", re.I)
    return re.compile(re.escape(alias))  # Indic: \b is unreliable around vowel signs


@lru_cache(maxsize=1)
def _alias_patterns() -> tuple[tuple[Brand, re.Pattern], ...]:
    return tuple((b, _alias_re(a)) for b in load_brands() for a in b.aliases)


def find_brands(*texts: str | None) -> list[Brand]:
    """Brands named in any of the texts (original message and its English translation), in order of first mention."""
    found: dict[str, tuple[int, Brand]] = {}
    for ti, text in enumerate(t for t in texts if t):
        t = _norm(text)
        for brand, pat in _alias_patterns():
            m = pat.search(t)
            if m and brand.id not in found:
                found[brand.id] = (ti * 100_000 + m.start(), brand)
    return [b for _, b in sorted(found.values(), key=lambda x: x[0])]


def official_owner(url_domain: str) -> Brand | None:
    reg, suffix = registered_domain(url_domain)
    return next((b for b in load_brands() if b.owns(reg, suffix)), None)


def brand_link_check(brands: list[Brand], url_domains: list[str]) -> dict | None:
    """'official' when a brand is named and every link is on a named brand's official domain;
    'mismatch' when a brand is named and some link is not. None when there is no brand or no link."""
    if not brands or not url_domains:
        return None
    for dom in url_domains:
        reg, suffix = registered_domain(dom)
        if not any(b.owns(reg, suffix) for b in brands):
            return {"status": "mismatch", "brand": brands[0].name, "domain": reg or dom}
    reg, suffix = registered_domain(url_domains[0])
    owner = next(b for b in brands if b.owns(reg, suffix))
    return {"status": "official", "brand": owner.name, "domain": reg}


def classify_sender(sender: str | None) -> str | None:
    """'dlt' | 'mobile' | 'other' | None (empty)."""
    if not sender or not sender.strip():
        return None
    s = sender.strip().upper()
    if DLT_RE.match(s):
        return "dlt"
    if MOBILE_RE.match(re.sub(r"[\s\-()]", "", s)):
        return "mobile"
    return "other"


def claimed_category(brands: list[Brand], *texts: str | None) -> str | None:
    """'bank' | 'telecom' | 'government' if the message claims to come from one (named brand first, then wording)."""
    for b in brands:
        if b.category in CLAIM_WORDS:
            return b.category
    joined = " ".join(t for t in texts if t).lower()
    for cat, words in CLAIM_WORDS.items():
        if any(re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", joined) for w in words):
            return cat
    return None
