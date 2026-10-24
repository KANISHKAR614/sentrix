"""Phase 2: train the text and URL models, save joblib pipelines and metrics.json.

Usage (laptop):  python ml/train.py
Kaggle:          python ml/train.py --data-dir /kaggle/input --out-dir /kaggle/working/models
Colab:           python ml/train.py --data-dir /content/data --out-dir /content/models
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score,
                             precision_score, recall_score)
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.features import MODEL_URL_FEATURES, domain_of, extract_url_features  # noqa: E402
from common import norm_for_overlap  # noqa: E402
from load_data import load_all  # noqa: E402


def metrics(y_true, y_pred) -> dict:
    y_true, y_pred = np.asarray(y_true), np.asarray(y_pred)
    if len(y_true) == 0:
        return {}
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    return {
        "n": int(len(y_true)),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, y_pred)), 4) if len(set(y_true)) > 1 else None,
        "confusion_matrix": cm.tolist(),  # [[TN, FP], [FN, TP]]
    }


def add_extra_train(tr: pd.DataFrame, te: pd.DataFrame, path: Path) -> tuple[pd.DataFrame, dict]:
    """Append training-only rows (translate-train). Rows whose text equals a test text are dropped."""
    raw = path.read_bytes()
    df = pd.read_csv(path, keep_default_na=False)
    col = "english_text" if "english_text" in df.columns else "text"
    extra = pd.DataFrame({"text": df[col].astype(str).str.strip(), "label": df["label"].astype(int)})
    extra = extra[extra["text"] != ""]
    test_norm = set(te["text"].map(norm_for_overlap))
    clash = extra["text"].map(norm_for_overlap).isin(test_norm)
    extra = extra[~clash]
    for c in tr.columns:  # same columns as the real training rows
        if c not in extra.columns:
            extra[c] = {"channel": "sms_translated", "language": "english", "source": path.name}.get(c, None)
    info = {"file": path.name, "sha256": hashlib.sha256(raw).hexdigest(), "rows_in_file": int(len(df)),
            "rows_added": int(len(extra)), "dropped_equal_to_test_text": int(clash.sum()),
            "label_counts": {str(k): int(v) for k, v in extra["label"].value_counts().items()}}
    print(f"  extra training rows from {path.name}: +{len(extra):,} (dropped {int(clash.sum())} equal to a test text); "
          f"test split unchanged ({len(te):,})")
    return pd.concat([tr, extra[tr.columns]], ignore_index=True), info


def build_text_lr() -> Pipeline:
    union = FeatureUnion([
        ("word", TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=2, max_features=50000,
                                 sublinear_tf=True, strip_accents=None, lowercase=True)),
        ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), max_features=50000, sublinear_tf=True)),
    ], n_jobs=-1)
    return Pipeline([("features", union), ("clf", LogisticRegression(class_weight="balanced", max_iter=2000))])


def build_text_nb() -> Pipeline:
    return Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=50000, sublinear_tf=True)),
                     ("clf", MultinomialNB())])


def url_matrix(urls: pd.Series) -> pd.DataFrame:
    return pd.DataFrame([extract_url_features(u) for u in urls])


def timed(name: str, fn):
    t0 = time.perf_counter()
    out = fn()
    dt = time.perf_counter() - t0
    print(f"  trained {name:<28} in {dt:6.2f}s")
    return out, round(dt, 2)


def text_breakdown(test: pd.DataFrame, pred: np.ndarray) -> dict:
    out = {"overall": metrics(test["label"], pred)}
    for ch in ("sms", "email", "custom"):
        m = (test["channel"] == ch).to_numpy()
        if m.any():
            out[ch] = metrics(test["label"][m], pred[m])
    if (test["channel"] == "custom").any():
        out["per_language"] = {lang: metrics(test["label"][m], pred[m])
                               for lang in sorted(test["language"].unique())
                               if (m := (test["language"] == lang).to_numpy()).any()}
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=str(ROOT / "data" / "kaggle"))
    ap.add_argument("--out-dir", default=str(ROOT / "models"))
    ap.add_argument("--custom-dir", default=str(ROOT / "data" / "custom"))
    ap.add_argument("--extra-train", help="CSV of extra TRAINING-ONLY rows (english_text|text, label), e.g. translate-train "
                                          "output data/translate_train/hi_train_en.csv; appended after the split, "
                                          "so the test split and its metrics stay comparable")
    a = ap.parse_args()
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    data = load_all(Path(a.data_dir), Path(a.custom_dir))
    text, urls = data["text"], data["url"]

    # ------------------------------------------------------------ text lane
    print("\nTEXT LANE")
    if text.groupby("channel")["label"].nunique().min() < 2:
        one = text.groupby("channel")["label"].nunique()
        print(f"  !! channel(s) with only one class: {list(one[one < 2].index)} -> metrics for them are one-sided")
    strat = text["channel"] + "_" + text["label"].astype(str)
    tr, te = train_test_split(text, test_size=0.2, stratify=strat, random_state=42)
    print(f"  split: train {len(tr):,} / test {len(te):,} (stratified by channel+label, random_state=42)")
    extra_info = None
    if a.extra_train:
        tr, extra_info = add_extra_train(tr, te, Path(a.extra_train))
    lr, t_lr = timed("A: TF-IDF word+char + LR", lambda: build_text_lr().fit(tr["text"], tr["label"]))
    nb, t_nb = timed("B: TF-IDF word + MultinomialNB", lambda: build_text_nb().fit(tr["text"], tr["label"]))
    m_lr = text_breakdown(te, lr.predict(te["text"]))
    m_nb = text_breakdown(te, nb.predict(te["text"]))

    # ------------------------------------------------------------- URL lane
    print("\nURL LANE")
    X = url_matrix(urls["url"])[MODEL_URL_FEATURES]
    y = urls["label"].to_numpy()
    Xtr, Xte, ytr, yte, utr, ute = train_test_split(X, y, urls["url"], test_size=0.2, stratify=y, random_state=42)
    print(f"  split: train {len(Xtr):,} / test {len(Xte):,}; model features: {MODEL_URL_FEATURES}")
    cands = {
        "logistic_regression": Pipeline([("scale", StandardScaler()),
                                         ("clf", LogisticRegression(class_weight="balanced", max_iter=2000))]),
        "random_forest": Pipeline([("clf", RandomForestClassifier(n_estimators=200, n_jobs=-1, random_state=42,
                                                                  class_weight="balanced", min_samples_leaf=10))]),
    }
    url_results, url_models, url_times = {}, {}, {}
    for name, pipe in cands.items():
        url_models[name], url_times[name] = timed(name, lambda p=pipe: p.fit(Xtr, ytr))
        url_results[name] = metrics(yte, url_models[name].predict(Xte))
        url_results[name]["legit_recall"] = round(float(recall_score(yte, url_models[name].predict(Xte), pos_label=0)), 4)
    best = max(url_results, key=lambda k: url_results[k]["f1"])
    print(f"  best URL model by validation F1: {best}")
    # Extra honesty check: domain-disjoint split (no domain in both train and test).
    groups = urls["url"].map(domain_of)
    gtr, gte = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42).split(X, y, groups))
    gm = clone(cands[best]).fit(X.iloc[gtr], y[gtr])
    url_domain_disjoint = metrics(y[gte], gm.predict(X.iloc[gte]))
    url_domain_disjoint["legit_recall"] = round(float(recall_score(y[gte], gm.predict(X.iloc[gte]), pos_label=0)), 4)

    # ---------------------------------------------------------------- save
    joblib.dump(lr, out / "text_lr.joblib")
    joblib.dump(nb, out / "text_nb.joblib")
    joblib.dump(url_models[best], out / "url_model.joblib")
    now = datetime.now(timezone.utc)
    digest = hashlib.sha1(json.dumps([len(text), len(urls), m_lr["overall"]["f1"],
                                      extra_info["sha256"] if extra_info else None]).encode()).hexdigest()[:6]
    version = f"sentrix-{now:%Y.%m.%d}-{digest}"
    roles = data["roles"]
    report = {
        "model_version": version,
        "training_date": now.isoformat(timespec="seconds"),
        "sklearn_version": sklearn.__version__,
        "data_source": "kaggle" if not data["custom_rows"] else "kaggle+custom",
        "tamil_data_found": data["tamil_data_found"],
        "hardware": data["hardware"],
        "capping": data["capping"],
        "files": roles,
        "label_mappings": {k: v.get("label_mapping") for k, v in roles.items()},
        "overlap": roles.get("multi", {}).get("overlap_with_spam_csv"),
        "dataset": {
            "text_rows": int(len(text)), "url_rows": int(len(urls)),
            "text_by_channel": {f"{c}_{l}": int(n) for (c, l), n in text.groupby(["channel", "label"]).size().items()},
            "url_by_label": {str(k): int(v) for k, v in urls["label"].value_counts().items()},
            "text_train": int(len(tr)), "text_test": int(len(te)), "url_train": int(len(Xtr)), "url_test": int(len(Xte)),
            "extra_train": extra_info,
        },
        "text": {
            "primary": "logistic_regression",
            "logistic_regression": {**m_lr, "train_seconds": t_lr,
                                    "description": "TF-IDF word(1,2)+char_wb(2,5) -> LogisticRegression(balanced)"},
            "naive_bayes": {**m_nb, "train_seconds": t_nb, "description": "TF-IDF word(1,2) -> MultinomialNB"},
        },
        "url": {
            "selected": best, "features": MODEL_URL_FEATURES,
            "excluded_features": {"uses_https": "confounded in training data (legit URLs are bare domains / "
                                                "2002-era http); kept as rule evidence only"},
            **{k: {**v, "train_seconds": url_times[k]} for k, v in url_results.items()},
            "domain_disjoint_check": url_domain_disjoint,
        },
        "thresholds": {"scam": 0.7, "suspicious": 0.4},
    }
    (out / "metrics.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\nRESULTS (test split)")
    print(f"{'model':<26}{'slice':<8}{'acc':>7}{'prec':>7}{'rec':>7}{'f1':>7}  confusion [[TN,FP],[FN,TP]]")
    for name, m in (("A: LR (word+char)", m_lr), ("B: MultinomialNB", m_nb)):
        for sl in ("overall", "sms", "email", "custom"):
            if sl in m:
                r = m[sl]
                print(f"{name:<26}{sl:<8}{r['accuracy']:>7.3f}{r['precision']:>7.3f}{r['recall']:>7.3f}{r['f1']:>7.3f}  {r['confusion_matrix']}")
    for k, r in url_results.items():
        print(f"{'URL ' + k:<26}{'url':<8}{r['accuracy']:>7.3f}{r['precision']:>7.3f}{r['recall']:>7.3f}{r['f1']:>7.3f}  "
              f"{r['confusion_matrix']}  legit-recall {r['legit_recall']:.3f}")
    r = url_domain_disjoint
    print(f"{'URL ' + best + ' (domain-disj.)':<26}{'url':<8}{r['accuracy']:>7.3f}{r['precision']:>7.3f}{r['recall']:>7.3f}"
          f"{r['f1']:>7.3f}  {r['confusion_matrix']}  legit-recall {r['legit_recall']:.3f}")
    print(f"\nsaved models + metrics.json to {out}  (version {version}, scikit-learn {sklearn.__version__})")


if __name__ == "__main__":
    main()
