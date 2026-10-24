"""Phase 0 dataset report: schema, labels, nulls, duplicates, Excel truncation,
file roles, Tamil-script check and SMS overlap check.

Usage:  python ml/inspect_data.py [--data-dir data/kaggle]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (  # noqa: E402
    EXCEL_MAX, ROLE_PATTERNS, find_files, has_tamil, is_text_col, norm_for_overlap, read_any, sheet_names,
    valid_email_rows,
)


def describe(name: str, path: Path) -> pd.DataFrame:
    print("=" * 100)
    print(f"FILE: {path.name}")
    print(f"  sheets: {sheet_names(path)}")
    df = read_any(path)
    print(f"  rows: {len(df):,}   columns: {len(df.columns)}")
    cols = list(df.columns)
    shown = cols if len(cols) <= 30 else cols[:30] + [f"... (+{len(cols) - 30} more)"]
    print(f"  columns: {shown}")
    print("  dtypes:")
    for c in cols[:30]:
        print(f"    {str(c)[:40]:<40} {df[c].dtype}")
    print("  first 5 rows:")
    head = df.head(5).copy()
    for c in head.columns:
        if is_text_col(head[c]):
            head[c] = head[c].astype(str).str.replace(r"\s+", " ", regex=True).str.slice(0, 100)
    with pd.option_context("display.max_columns", 12, "display.width", 200, "display.max_colwidth", 100):
        print(head.iloc[:, :12].to_string())
    label_col = next((c for c in cols if str(c).lower() in ("label", "v1", "status", "class", "type", "labels")), None)
    if label_col is not None:
        print(f"  label column '{label_col}' values:")
        print("    " + df[label_col].value_counts(dropna=False).to_string().replace("\n", "\n    "))
    else:
        print("  label column: (none found)")
    nulls = df.isna().sum()
    nulls = nulls[nulls > 0]
    print(f"  nulls: {dict(nulls) if len(nulls) else 'none'}")
    print(f"  duplicate rows: {int(df.duplicated().sum()):,}")
    obj_cols = [c for c in cols if is_text_col(df[c])]
    for c in obj_cols:
        lens = df[c].dropna().astype(str).str.len()
        if lens.empty:
            continue
        trunc = int((lens == EXCEL_MAX).sum())
        flag = f"  <-- {trunc} cell(s) of exactly {EXCEL_MAX} chars: TRUNCATED BY EXCEL" if trunc else ""
        if lens.max() > 200 or trunc:
            print(f"  max text length '{c}': {int(lens.max()):,}{flag}")
    return df


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=str(Path(__file__).resolve().parents[1] / "data" / "kaggle"))
    args = ap.parse_args()
    files = find_files(Path(args.data_dir))
    frames: dict[str, pd.DataFrame] = {}
    for key in ROLE_PATTERNS:
        if key not in files:
            print(f"!! MISSING: {key}")
            continue
        frames[key] = describe(key, files[key])

    print("\n" + "=" * 100)
    print("ROLE DECISIONS (from actual columns)")
    roles = []
    if "spam" in frames:
        df = frames["spam"]
        unnamed = [c for c in df.columns if str(c).startswith("Unnamed")]
        roles.append(("spam", "SMS text (v1=label ham/spam, v2=text)", f"drop {len(unnamed)} empty Unnamed cols"))
    for k in ("easy_ham", "hard_ham"):
        if k in frames:
            df = frames[k]
            v = int(valid_email_rows(df).sum())
            roles.append((k, "legit emails (label 0, no label column)",
                          f"{v:,} real emails / {len(df):,} rows (rest = body lines split by Excel)"))
    if "phishing" in frames:
        df = frames["phishing"]
        text_cols = [c for c in df.columns if is_text_col(df[c])]
        sample = " ".join(df[text_cols[0]].astype(str).head(50)) if text_cols else ""
        is_url = sample.count("http") + sample.count("www.") > 30 and df[text_cols[0]].astype(str).str.len().median() < 200
        roles.append(("phishing", "raw URLs (URL lane)" if is_url else "phishing email text (label 1)",
                      f"{int(valid_email_rows(df).sum()):,} real emails / {len(df):,} rows; same e-mail schema"))
    if "features" in frames:
        f = frames["features"]
        roles.append(("features", "URL lane: raw url + features + label",
                      f"label counts {f['label'].value_counts().to_dict()} (legit = bare domains)"))
    if "multi" in frames:
        df = frames["multi"]
        langs = [c for c in df.columns if c not in ("labels", "label")]
        tamil = any(df[c].astype(str).map(has_tamil).any() for c in langs)
        roles.append(("multi", f"multilingual SMS, language columns {langs}", f"Tamil script present: {tamil}"))
    print(f"{'key':<10} | {'role':<48} | notes")
    print("-" * 100)
    for r in roles:
        print(f"{r[0]:<10} | {r[1]:<48} | {r[2]}")

    if "multi" in frames and "spam" in frames:
        sms = set(frames["spam"]["v2"].dropna().astype(str).map(norm_for_overlap))
        en = frames["multi"]["text"].dropna().astype(str).map(norm_for_overlap)
        hit = int(en.isin(sms).sum())
        email_classes = {0: "easy_ham" in frames or "hard_ham" in frames, 1: "phishing" in frames}
        print(f"\nEMAIL SIDE: legit={email_classes[0]} phishing={email_classes[1]} -> "
              f"{'both classes present' if all(email_classes.values()) else 'ONLY ONE CLASS – train on SMS + balanced email'}")
        print(f"\nOVERLAP: {hit:,}/{len(en):,} English texts in data-en-hi-de-fr also appear in spam.csv "
              f"({hit / max(len(en), 1):.1%}).")
        if hit / max(len(en), 1) > 0.3:
            print("  -> LARGE overlap: the file is a machine-translated copy of SMS Spam Collection. "
                  "EXCLUDED from training and English evaluation (it would leak test rows into training).")


if __name__ == "__main__":
    main()
