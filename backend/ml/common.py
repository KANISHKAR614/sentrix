"""Shared helpers for the ml/ scripts: file discovery, robust reading, normalisation."""
from __future__ import annotations

import html
import re
import unicodedata
from pathlib import Path

import pandas as pd

EXCEL_MAX = 32767
TAMIL_RE = re.compile(r"[஀-௿]")
EMAIL_ADDR_RE = re.compile(r"^[^\s@<>]+@[^\s@<>]+$")
URL_IN_TEXT_RE = re.compile(r"""(?:https?://|www\.)[^\s<>"'()\[\]{}]+""", re.IGNORECASE)
MOJIBAKE_HINTS = ("Ã", "Â", "â€", "à¤", "à¥", "à®", "à¯")

# key -> filename pattern (names may be truncated, so match by prefix)
ROLE_PATTERNS = {
    "spam": "spam.csv",
    "easy_ham": "data_extracted_easy_ha",
    "hard_ham": "data_extracted_hard_ha",
    "phishing": "phishing.csv",
    "features": "phishing_features",
    "multi": "data-en-hi-de-fr",
}


def find_files(data_dir: Path) -> dict[str, Path]:
    """Match files by pattern; prefer .csv over .xlsx when both exist. Searches recursively
    so Kaggle's /kaggle/input/<dataset>/... layout also works."""
    found: dict[str, Path] = {}
    candidates = [p for p in Path(data_dir).rglob("*") if p.is_file() and p.suffix.lower() in (".csv", ".xlsx")]
    for key, pat in ROLE_PATTERNS.items():
        matches = [p for p in candidates if p.name.lower().startswith(pat.lower())]
        if key == "phishing":
            matches = [p for p in matches if not p.name.lower().startswith("phishing_features")]
        if not matches:
            continue
        matches.sort(key=lambda p: (p.suffix.lower() != ".csv", len(p.name)))
        found[key] = matches[0]
    return found


def sheet_names(path: Path) -> list[str]:
    if path.suffix.lower() == ".xlsx":
        return pd.ExcelFile(path, engine="openpyxl").sheet_names
    return ["(csv)"]


def read_any(path: Path) -> pd.DataFrame:
    if path.suffix.lower() == ".xlsx":
        return pd.read_excel(path, engine="openpyxl", sheet_name=0)
    try:
        return pd.read_csv(path, encoding="utf-8", low_memory=False)
    except UnicodeDecodeError:
        return pd.read_csv(path, encoding="latin-1", low_memory=False)


def is_text_col(s: pd.Series) -> bool:
    return pd.api.types.is_object_dtype(s) or pd.api.types.is_string_dtype(s)


def fix_mojibake(s: str) -> str:
    """Repair UTF-8 text that was decoded as cp1252/latin-1 (e.g. 'PayPalÂ®' -> 'PayPal®').
    Works per character so partly-repaired strings (Hindi column) are fixed too."""
    if not any(h in s for h in MOJIBAKE_HINTS):
        return s
    buf = bytearray()
    for ch in s:
        try:
            buf += ch.encode("cp1252")
        except UnicodeEncodeError:
            buf += bytes([ord(ch)]) if ord(ch) < 256 else ch.encode("utf-8")
    try:
        return buf.decode("utf-8")
    except UnicodeDecodeError:
        return s


def has_tamil(s: str) -> bool:
    s = str(s)
    return bool(TAMIL_RE.search(fix_mojibake(s))) or "à®" in s or "à¯" in s


def strip_html(s: str) -> str:
    s = re.sub(r"(?is)<(script|style).*?</\1>", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return html.unescape(s)


def clean_text(s: str) -> str:
    s = unicodedata.normalize("NFC", fix_mojibake(str(s)))
    return re.sub(r"\s+", " ", s).strip()


def norm_for_overlap(s: str) -> str:
    s = clean_text(s).lower()
    return re.sub(r"[^\w]+", "", s)


def valid_email_rows(df: pd.DataFrame) -> pd.Series:
    """The Kaggle email CSVs were opened/saved in Excel, which split multi-line bodies into
    extra rows. A real email row has a sender address in From and a non-empty Body."""
    from_ok = df["From"].astype(str).str.strip().str.match(EMAIL_ADDR_RE)
    body_ok = df["Body"].notna() & (df["Body"].astype(str).str.strip().str.len() > 0)
    subj_ok = df["Subject"].notna()
    return from_ok & (body_ok | subj_ok)


def extract_urls(text: str) -> list[str]:
    out = []
    for m in URL_IN_TEXT_RE.findall(str(text)):
        u = m.rstrip(".,;:!?*")
        if len(u) > 10:
            out.append(u)
    return out
