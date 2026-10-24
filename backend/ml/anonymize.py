"""Mask personal data in a raw CSV of collected messages, then write it to data/custom/.

Masks: phone numbers, e-mail addresses, OTP / account-like digit runs (4+ digits) and @handles.
Usage:  python ml/anonymize.py --in raw.csv [--out data/custom/<name>.csv] [--text-col text]
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import read_any  # noqa: E402

PATTERNS = [
    ("email", re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[EMAIL]"),
    ("phone", re.compile(r"(?<!\w)\+?\d[\d\s\-().]{8,16}\d(?!\w)"), "[PHONE]"),
    ("digits", re.compile(r"(?<!\w)\d{4,}(?!\w)"), "[NUM]"),
    ("handle", re.compile(r"(?<![\w@])@[A-Za-z0-9_.]{2,}"), "[HANDLE]"),
]


def anonymize(text: str, counts: dict) -> str:
    for name, pat, repl in PATTERNS:
        text, n = pat.subn(repl, text)
        counts[name] = counts.get(name, 0) + n
    return text


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", required=True)
    ap.add_argument("--out")
    ap.add_argument("--text-col", default="text")
    a = ap.parse_args()
    src = Path(a.inp)
    df = read_any(src)
    if a.text_col not in df.columns:
        sys.exit(f"column '{a.text_col}' not found; columns are {list(df.columns)}")
    counts: dict[str, int] = {}
    df[a.text_col] = df[a.text_col].astype(str).map(lambda t: anonymize(t, counts))
    out = Path(a.out) if a.out else ROOT / "data" / "custom" / f"{src.stem}_anon.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out, index=False, encoding="utf-8")
    print(f"rows: {len(df):,}")
    for k, v in counts.items():
        print(f"  masked {k:<7}: {v:,}")
    print(f"  total masked items: {sum(counts.values()):,}")
    print(f"written: {out}")
    print("Next: python ml/validate_custom.py")


if __name__ == "__main__":
    main()
