"""Detect the script of a message from Unicode ranges (no ML, no network).

Romanised Indian-language text ("Tanglish", Hinglish …) is Latin script and is treated as English on purpose.
"""
from __future__ import annotations

from .features import URL_RE

# ISO 639-1 code -> (first, last) code point of the script's Unicode block
SCRIPTS: dict[str, tuple[int, int]] = {
    "ta": (0x0B80, 0x0BFF),  # Tamil
    "kn": (0x0C80, 0x0CFF),  # Kannada
    "hi": (0x0900, 0x097F),  # Devanagari (Hindi)
    "ml": (0x0D00, 0x0D7F),  # Malayalam
    "te": (0x0C00, 0x0C7F),  # Telugu
}
LANGUAGE_NAME = {"en": "english", "ta": "tamil", "kn": "kannada", "hi": "hindi", "ml": "malayalam", "te": "telugu"}
# share of letters that must be in one Indic script before the message is translated;
# below it a few Indic words inside English text are left to the English model
MIN_SCRIPT_SHARE = 0.3


def script_of(ch: str) -> str | None:
    cp = ord(ch)
    for lang, (lo, hi) in SCRIPTS.items():
        if lo <= cp <= hi:
            return lang
    return None


def script_shares(text: str) -> dict[str, float]:
    """Share of letters per Indic script, URLs ignored (combining vowel signs count as letters)."""
    counts: dict[str, int] = {}
    letters = 0
    for ch in URL_RE.sub(" ", text):
        lang = script_of(ch)
        if lang:
            counts[lang] = counts.get(lang, 0) + 1
            letters += 1
        elif ch.isalpha():
            letters += 1
    return {k: v / letters for k, v in counts.items()} if letters else {}


def detect_language(text: str) -> str:
    """'ta' | 'kn' | 'hi' | 'ml' | 'te' for the dominant Indic script, otherwise 'en'."""
    shares = script_shares(text)
    if not shares:
        return "en"
    lang, share = max(shares.items(), key=lambda kv: kv[1])
    return lang if share >= MIN_SCRIPT_SHARE else "en"
