"""Phase 1: load + normalise the Kaggle files (and data/custom/*.csv) into two tables.

text lane -> columns: text, label (1 = scam/spam/phishing, 0 = legit), language, source, channel
url lane  -> columns: url, label, source

Usage:  python ml/load_data.py [--data-dir data/kaggle] [--custom-dir data/custom]
"""
from __future__ import annotations

import argparse
import ctypes
import os
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.features import domain_of  # noqa: E402
from common import (  # noqa: E402
    clean_text, extract_urls, find_files, has_tamil, norm_for_overlap, read_any, strip_html, valid_email_rows,
)

EMAIL_MAX_CHARS = 3000
URLS_PER_DOMAIN = 25  # stop one newsletter domain (e.g. clickthru.online.com) dominating the legit URLs


def ram_gb() -> float:
    try:
        if os.name == "nt":
            class MS(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                            ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                            ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                            ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                            ("sullAvailExtendedVirtual", ctypes.c_ulonglong)]
            ms = MS()
            ms.dwLength = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(ms))
            return ms.ullTotalPhys / 1024 ** 3
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024 ** 3
    except Exception:
        return 8.0


def stratified_cap(df: pd.DataFrame, cap: int, name: str, log: list) -> pd.DataFrame:
    """Stratified down-sampling to `cap` rows. A class that is <5% of the source is kept whole
    (pure proportional sampling would throw away most of a tiny minority class)."""
    if len(df) <= cap:
        return df
    counts = df["label"].value_counts()
    keep_whole = [c for c, n in counts.items() if n / len(df) < 0.05]
    fixed = df[df["label"].isin(keep_whole)]
    rest = df[~df["label"].isin(keep_whole)]
    frac = (cap - len(fixed)) / len(rest)
    sampled = rest.groupby("label", group_keys=False).sample(frac=frac, random_state=42)
    out = pd.concat([fixed, sampled]).sample(frac=1, random_state=42).reset_index(drop=True)
    msg = f"CAP {name}: {len(df):,} -> {len(out):,} rows (stratified; minority class(es) {keep_whole} kept whole)"
    print("  " + msg)
    log.append(msg)
    return out


def _email_frame(path: Path, label: int, source: str) -> tuple[pd.DataFrame, dict]:
    raw = read_any(path)
    valid = raw[valid_email_rows(raw)]
    subj = valid["Subject"].fillna("").astype(str)
    body = valid["Body"].fillna("").astype(str)
    text = (subj + " \n " + body.map(strip_html)).map(clean_text).str.slice(0, EMAIL_MAX_CHARS)
    df = pd.DataFrame({"text": text, "label": label, "language": "english", "source": source, "channel": "email"})
    info = {"rows_raw": len(raw), "rows_valid_email": len(valid),
            "note": f"{len(raw) - len(valid):,} broken rows (body lines split into rows by Excel) dropped"}
    return df, info, valid["Body"].fillna("").astype(str)


def load_text(data_dir: Path, custom_dir: Path, cap: int, log: list) -> tuple[pd.DataFrame, dict]:
    files = find_files(data_dir)
    roles: dict[str, dict] = {}
    frames = []
    bodies: dict[str, pd.Series] = {}

    if "spam" in files:
        raw = read_any(files["spam"])
        raw = raw.drop(columns=[c for c in raw.columns if str(c).startswith("Unnamed")])
        mapping = {"ham": 0, "spam": 1}
        df = pd.DataFrame({"text": raw["v2"].astype(str).map(clean_text),
                           "label": raw["v1"].str.strip().str.lower().map(mapping),
                           "language": "english", "source": files["spam"].name, "channel": "sms"})
        frames.append(df)
        roles["spam"] = {"file": files["spam"].name, "role": "SMS text (training)", "rows_raw": len(raw),
                         "label_mapping": {"v1=ham": 0, "v1=spam": 1}, "text_column": "v2"}
        print(f"  label mapping spam.csv: v1 ham->0, spam->1 (text = v2, dropped empty Unnamed cols)")

    for key, label, role in (("easy_ham", 0, "legit emails (training)"), ("hard_ham", 0, "legit emails (training)"),
                             ("phishing", 1, "phishing emails (training)")):
        if key not in files:
            continue
        df, info, body = _email_frame(files[key], label, files[key].name)
        frames.append(df)
        bodies[key] = body
        roles[key] = {"file": files[key].name, "role": role, **info,
                      "label_mapping": {"(whole file)": label}, "text_column": "Subject + Body (HTML stripped)"}
        print(f"  label mapping {files[key].name}: whole file -> {label}  ({info['note']})")

    if "multi" in files:
        raw = read_any(files["multi"])
        tamil = bool(any(raw[c].astype(str).map(has_tamil).any() for c in raw.columns))
        sms_norm = set(frames[0]["text"].map(norm_for_overlap)) if "spam" in roles else set()
        en_norm = raw["text"].astype(str).map(norm_for_overlap)
        overlap = int(en_norm.isin(sms_norm).sum())
        ratio = overlap / max(len(raw), 1)
        roles["multi"] = {
            "file": files["multi"].name, "role": "EXCLUDED (machine-translated copy of SMS Spam Collection)"
            if ratio > 0.3 else "multilingual SMS", "rows_raw": len(raw),
            "languages": ["english", "hindi", "german", "french"], "tamil_script_found": tamil,
            "overlap_with_spam_csv": {"overlapping": overlap, "total": len(raw), "ratio": round(ratio, 4)},
            "label_mapping": {"labels=ham": 0, "labels=spam": 1}, "used_for_training": ratio <= 0.3,
        }
        print(f"  multilingual file: {overlap:,}/{len(raw):,} ({ratio:.1%}) English rows duplicate spam.csv -> "
              f"{'EXCLUDED from training/evaluation' if ratio > 0.3 else 'used'}; Tamil script: {tamil}")

    custom_rows = 0
    for p in sorted(Path(custom_dir).glob("*.csv")) if Path(custom_dir).exists() else []:
        c = read_any(p)
        need = {"text", "label", "language", "source"}
        if not need.issubset(c.columns):
            print(f"  !! skipping {p.name}: needs columns {sorted(need)}")
            continue
        c = c[list(need)].dropna(subset=["text", "label"])
        c["text"] = c["text"].astype(str).map(clean_text)
        c["label"] = c["label"].astype(int)
        c["language"] = c["language"].astype(str).str.lower().str.strip()
        c["channel"] = "custom"
        frames.append(c)
        custom_rows += len(c)
        roles[f"custom:{p.name}"] = {"file": p.name, "role": "custom collected messages (training + held-out test)",
                                     "rows_raw": len(c), "label_mapping": {"label": "0/1 as given"}}
        print(f"  custom file {p.name}: {len(c):,} rows")

    df = pd.concat(frames, ignore_index=True)
    df = df[df["text"].str.len() > 0].dropna(subset=["label"])
    df["label"] = df["label"].astype(int)
    before = len(df)
    df["_k"] = df["text"].map(norm_for_overlap)
    conflict = df.groupby("_k")["label"].nunique()
    conflicts = set(conflict[conflict > 1].index)
    df = df[~df["_k"].isin(conflicts)].drop_duplicates("_k").drop(columns="_k")
    print(f"  dedup (exact after normalising, across files): {before:,} -> {len(df):,} rows "
          f"({len(conflicts)} texts with conflicting labels removed)")

    parts = []
    for src, g in df.groupby("source", sort=False):
        parts.append(stratified_cap(g, cap, src, log))
    df = pd.concat(parts, ignore_index=True)
    for key, r in roles.items():
        if key == "multi":
            continue
        r["rows_used"] = int((df["source"] == r["file"]).sum()) if not key.startswith("custom:") else int(
            (df["source"].isin(df[df["channel"] == "custom"]["source"])).sum())
    tamil_found = bool((df["language"] == "tamil").any() or df["text"].map(has_tamil).sum() >= 50)
    return df.reset_index(drop=True), {"roles": roles, "tamil_data_found": tamil_found,
                                       "custom_rows": custom_rows, "_bodies": bodies}


def load_urls(data_dir: Path, bodies: dict[str, pd.Series], cap: int, log: list) -> tuple[pd.DataFrame, dict]:
    files = find_files(data_dir)
    roles: dict[str, dict] = {}
    frames = []
    if "features" in files:
        raw = read_any(files["features"])
        df = pd.DataFrame({"url": raw["url"].astype(str).str.strip(), "label": raw["label"].astype(int),
                           "source": files["features"].name})
        frames.append(df)
        roles["features"] = {"file": files["features"].name, "role": "URL lane (raw url column + label)",
                             "rows_raw": len(raw), "label_mapping": {"label=1": "phishing (1)", "label=0": "legit (0)"},
                             "class_counts": {str(k): int(v) for k, v in raw["label"].value_counts().items()},
                             "columns_reproduced_by_extractor": {
                                 "url_length": "url_length (ours excludes the scheme)", "num_dots": "num_dots",
                                 "has_https": "uses_https", "has_ip": "has_ip_host", "digits_count": "num_digits",
                                 "special_char_count": "num_special (ours counts @?=%&~ only)",
                                 "suspicious_words": "suspicious_words_count (our word list)", "tld": "tld_suspicious"},
                             "note": "raw URLs available -> features recomputed by app/features.py"}
        print(f"  label mapping {files['features'].name}: label 1 -> phishing, 0 -> legit "
              f"(counts {roles['features']['class_counts']}); raw URLs present -> recomputing OUR features")
    # Legit URLs from the ham e-mails (real links in real legit mail) balance the 820 bare-domain legit rows.
    ham_urls = []
    for key in ("easy_ham", "hard_ham"):
        if key in bodies:
            for b in bodies[key]:
                ham_urls.extend(extract_urls(b))
    if ham_urls:
        h = pd.DataFrame({"url": ham_urls}).drop_duplicates()
        h["domain"] = h["url"].map(domain_of)
        h = h[h["domain"].str.contains(r"\.", regex=True)]
        h = h.groupby("domain", group_keys=False).head(URLS_PER_DOMAIN)
        frames.append(pd.DataFrame({"url": h["url"], "label": 0, "source": "ham e-mail links"}))
        roles["ham_links"] = {"file": "easy_ham + hard_ham bodies", "role": "URL lane legit links (label 0)",
                              "rows_raw": len(ham_urls), "rows_used": len(h),
                              "label_mapping": {"link in legit e-mail": 0},
                              "note": f"unique URLs, max {URLS_PER_DOMAIN} per domain"}
        print(f"  legit URLs from ham e-mail bodies: {len(ham_urls):,} found -> {len(h):,} used (label 0)")
    df = pd.concat(frames, ignore_index=True).drop_duplicates("url")
    parts = [stratified_cap(g, cap, src, log) for src, g in df.groupby("source", sort=False)]
    df = pd.concat(parts, ignore_index=True)
    if "features" in roles:
        roles["features"]["rows_used"] = int((df["source"] == roles["features"]["file"]).sum())
    return df.reset_index(drop=True), {"roles": roles}


def load_all(data_dir: Path, custom_dir: Path) -> dict:
    cores = os.cpu_count() or 1
    ram = ram_gb()
    cap = 30000 if ram < 6 else 60000
    print(f"CPU cores: {cores}   RAM: {ram:.1f} GB   per-source cap: {cap:,} rows")
    log: list[str] = []
    print("TEXT LANE")
    text_df, text_rep = load_text(Path(data_dir), Path(custom_dir), cap, log)
    print("URL LANE")
    url_df, url_rep = load_urls(Path(data_dir), text_rep.pop("_bodies"), cap, log)
    return {"text": text_df, "url": url_df, "roles": {**text_rep["roles"], **url_rep["roles"]},
            "tamil_data_found": text_rep["tamil_data_found"], "custom_rows": text_rep["custom_rows"],
            "capping": log, "hardware": {"cpu_cores": cores, "ram_gb": round(ram, 1), "cap": cap}}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=str(ROOT / "data" / "kaggle"))
    ap.add_argument("--custom-dir", default=str(ROOT / "data" / "custom"))
    a = ap.parse_args()
    d = load_all(Path(a.data_dir), Path(a.custom_dir))
    t, u = d["text"], d["url"]
    print("\nTEXT:", len(t), "\n", t.groupby(["channel", "label"]).size().to_string())
    print("URL:", len(u), "\n", u.groupby(["source", "label"]).size().to_string())
    print("tamil_data_found:", d["tamil_data_found"])
