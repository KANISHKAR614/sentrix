"""Build a leakage-free Hindi test set from the Kaggle "Multilingual Spam Data" file (data-en-hi-de-fr.csv).

That file is a machine-translated copy of spam.csv, so most rows are training data. A row is kept only if
  1. its English original is NOT in the training split (same split as train.py: random_state=42), and
  2. its English original is not a near-duplicate of any training text (char 3-5-gram TF-IDF cosine < 0.8), and
  3. its Hindi text is mainly Devanagari after mojibake repair.
Rows whose original is in the held-out 20% test split are allowed: the model never trained on them.

Writes data/eval/hi_multilingual_spam.csv (text,label – Hindi) and hi_multilingual_spam_en.csv (the English
originals of the same rows) plus a .json with every count.
Usage:  python ml/make_language_testset.py [--data-dir data/kaggle] [--out-dir data/eval]
"""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.script_detect import detect_language  # noqa: E402
from common import find_files, fix_mojibake, norm_for_overlap, read_any  # noqa: E402
from load_data import load_all  # noqa: E402

NEAR_DUP = 0.8


def norm(s) -> str:
    return norm_for_overlap(fix_mojibake(str(s)))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=str(ROOT / "data" / "kaggle"))
    ap.add_argument("--custom-dir", default=str(ROOT / "data" / "custom"))
    ap.add_argument("--out-dir", default=str(ROOT / "data" / "eval"))
    ap.add_argument("--train-out", default=str(ROOT / "data" / "translate_train" / "hi_train_input.csv"),
                    help="Hindi rows of the TRAINING split, for translate-train (id,hindi_text,label)")
    a = ap.parse_args()

    # the exact training split used by train.py
    with contextlib.redirect_stdout(io.StringIO()):
        data = load_all(Path(a.data_dir), Path(a.custom_dir))
    text = data["text"]
    strat = text["channel"] + "_" + text["label"].astype(str)
    tr, te = train_test_split(text, test_size=0.2, stratify=strat, random_state=42)
    train_n = tr["text"].map(norm).tolist()
    test_n = set(te["text"].map(norm))

    files = find_files(Path(a.data_dir))
    if "multi" not in files:
        sys.exit("data-en-hi-de-fr file not found in --data-dir")
    multi = read_any(files["multi"])
    multi["n"] = multi["text"].map(norm)
    counts = {"rows_in_file": len(multi)}

    exact_train = multi["n"].isin(set(train_n))
    counts["excluded_in_training_split"] = int(exact_train.sum())
    cand = multi[~exact_train].copy()

    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit(train_n + cand["n"].tolist())
    sim = (vec.transform(cand["n"]) @ vec.transform(train_n).T).max(axis=1)
    cand["max_sim_to_training"] = np.asarray(sim.todense()).ravel()
    near = cand["max_sim_to_training"] >= NEAR_DUP
    counts["excluded_near_duplicate_of_training"] = int(near.sum())
    cand = cand[~near]

    cand["hi"] = cand["text_hi"].map(lambda s: fix_mojibake(str(s)).strip())
    cand["en"] = cand["text"].map(lambda s: fix_mojibake(str(s)).strip())
    devanagari = cand["hi"].map(detect_language) == "hi"
    counts["excluded_hindi_not_devanagari"] = int((~devanagari).sum())
    cand = cand[devanagari]
    cand["label"] = (cand["labels"].astype(str).str.lower() == "spam").astype(int)
    counts["rows_used"] = len(cand)
    counts["from_held_out_test_split"] = int(cand["n"].isin(test_n).sum())
    counts["not_in_spam_csv"] = counts["rows_used"] - counts["from_held_out_test_split"]
    counts["label_counts"] = {"ham": int((cand["label"] == 0).sum()), "spam": int((cand["label"] == 1).sum())}

    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    # translate-train input: ONLY rows whose English original is in the training split.
    # Guard: none of them may be a test row (by multilingual-file id, English text or Hindi text).
    tt = multi[exact_train].copy()
    tt["hindi_text"] = tt["text_hi"].map(lambda s: fix_mojibake(str(s)).strip())
    tt["label"] = (tt["labels"].astype(str).str.lower() == "spam").astype(int)
    assert not set(tt.index) & set(cand.index), "a test row would be used for training"
    assert not set(tt["n"]) & set(cand["n"]), "a test row's English original is in the translate-train set"
    # the dataset's own translation maps a few different English messages to the same short Hindi string
    # ("आप कैसे हैं?"): drop those training rows so no exact test input is ever trained on
    clash = tt["hindi_text"].isin(set(cand["hi"]))
    counts["translate_train_dropped_same_hindi_as_test"] = int(clash.sum())
    tt = tt[~clash]
    assert not set(tt["hindi_text"]) & set(cand["hi"]), "a test row's Hindi text is in the translate-train set"
    train_out = Path(a.train_out)
    train_out.parent.mkdir(parents=True, exist_ok=True)
    tt.rename_axis("id").reset_index()[["id", "hindi_text", "label"]].to_csv(train_out, index=False)
    counts["translate_train_rows"] = len(tt)
    counts["translate_train_not_devanagari"] = int((tt["hindi_text"].map(detect_language) != "hi").sum())

    # the held-out English test split (same rows as metrics.json), for full-pipeline before/after measurements
    te[["text", "label"]].to_csv(out / "en_test_split.csv", index=False)
    counts["english_test_rows"] = len(te)
    cand[["hi", "label"]].rename(columns={"hi": "text"}).to_csv(out / "hi_multilingual_spam.csv", index=False)
    cand[["en", "label"]].rename(columns={"en": "text"}).to_csv(out / "hi_multilingual_spam_en.csv", index=False)
    info = {"source": f"Kaggle 'Multilingual Spam Data' ({files['multi'].name}), Hindi column",
            "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "near_duplicate_threshold": NEAR_DUP, "split": "train.py split, random_state=42", **counts,
            "source_id": "kaggle_multilingual_spam_hi",  # translated by the UI
            "caveat_id": "machine_translated_sms",  # the UI shows its own translated text for this id
            "caveat": "The dataset's Hindi is a machine translation of 2012-era UK SMS, so this measures Hindi->English "
                      "round-trip robustness, not performance on real Indian Hindi messages."}
    (out / "hi_multilingual_spam.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    for k, v in counts.items():
        print(f"  {k:<40} {v}")
    print(f"saved {out / 'hi_multilingual_spam.csv'} (+ _en.csv, .json), {out / 'en_test_split.csv'}, {train_out}")


if __name__ == "__main__":
    main()
