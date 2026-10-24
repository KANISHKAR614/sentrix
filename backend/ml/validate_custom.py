"""Check the collected CSVs in data/custom/: columns text,label,language,source; label 0/1;
language english|tamil; removes duplicates (rewrites the file) and prints counts.

Usage:  python ml/validate_custom.py [--dir data/custom]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import clean_text, norm_for_overlap, read_any  # noqa: E402

REQUIRED = ["text", "label", "language", "source"]
LANGS = {"english", "tamil"}


def validate(path: Path) -> bool:
    print(f"== {path.name}")
    df = read_any(path)
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        print(f"  ERROR: missing columns {missing} (need {REQUIRED})")
        return False
    ok = True
    df["text"] = df["text"].astype(str).map(clean_text)
    df["language"] = df["language"].astype(str).str.strip().str.lower()
    bad_label = ~df["label"].astype(str).str.strip().isin(["0", "1"])
    if bad_label.any():
        print(f"  ERROR: {int(bad_label.sum())} rows with label not 0/1, e.g. {df.loc[bad_label, 'label'].head(3).tolist()}")
        ok = False
    bad_lang = ~df["language"].isin(LANGS)
    if bad_lang.any():
        print(f"  ERROR: {int(bad_lang.sum())} rows with language not english/tamil: "
              f"{sorted(df.loc[bad_lang, 'language'].unique())[:5]}")
        ok = False
    empty = df["text"].str.len() == 0
    df = df[~empty]
    before = len(df)
    df = df.loc[~df["text"].map(norm_for_overlap).duplicated()]
    print(f"  rows: {before:,} -> {len(df):,} after removing {before - len(df):,} duplicates ({int(empty.sum())} empty dropped)")
    if ok:
        df["label"] = df["label"].astype(int)
        print("  counts per language/label:")
        print("    " + df.groupby(["language", "label"]).size().to_string().replace("\n", "\n    "))
        for lang, g in df.groupby("language"):
            if g["label"].nunique() < 2:
                print(f"  WARNING: '{lang}' has only one class ({g['label'].iloc[0]}) – the model cannot learn it")
            if len(g) < 100:
                print(f"  WARNING: '{lang}' has only {len(g)} rows (< 100) – metrics will be unreliable")
        df[REQUIRED].to_csv(path, index=False, encoding="utf-8")
    return ok


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(ROOT / "data" / "custom"))
    a = ap.parse_args()
    files = sorted(Path(a.dir).glob("*.csv"))
    if not files:
        print(f"no CSV files in {a.dir}")
        return
    results = [validate(p) for p in files]
    print(f"\n{sum(results)}/{len(results)} file(s) valid")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
