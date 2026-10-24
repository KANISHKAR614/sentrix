"""Test the saved models on real labelled messages WITHOUT training on them.

The CSV needs columns text,label (0/1) and optionally language. Writes models/real_eval.json,
which the /metrics page shows as "Real-world test".
Usage:  python ml/evaluate_real.py --file labelled.csv [--models-dir models]
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.analyzer import Models, TranslationUnavailable, analyze  # noqa: E402
from app.main import STATE  # noqa: E402,F401  (importing app.main also reads backend/.env)
from app.translator import TranslatorService  # noqa: E402
from common import read_any  # noqa: E402
from train import metrics  # noqa: E402


def show(name: str, m: dict) -> None:
    print(f"  {name:<10} n={m['n']:<5} precision {m['precision']:.3f}  recall {m['recall']:.3f}  "
          f"f1 {m['f1']:.3f}  confusion [[TN,FP],[FN,TP]] {m['confusion_matrix']}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--models-dir", default=str(ROOT / "models"))
    a = ap.parse_args()
    models = Models.load(Path(a.models_dir))
    df = read_any(Path(a.file)).dropna(subset=["text", "label"])
    df["label"] = df["label"].astype(int)
    if "language" not in df.columns:
        df["language"] = "unknown"
    # full app pipeline (translation, message lane, URL lane, Tamil rule weighting), same as the live API;
    # TRANSLATOR=none skips loading the model (then only English/Tamil rows can be scored)
    translator = TranslatorService()
    translator.start(background=False)
    try:
        df["prob"] = [analyze(models, str(t)[:5000], translator=translator)["probability"] for t in df["text"]]
    except TranslationUnavailable as e:
        sys.exit(f"cannot score a {e.lang} message without the translator ({e.reason}). "
                 "Install requirements-translate.txt and set TRANSLATOR=indictrans2.")
    df["pred"] = (df["prob"] >= 0.5).astype(int)
    overall = metrics(df["label"], df["pred"])
    per_lang = {lang: metrics(g["label"], g["pred"]) for lang, g in df.groupby("language")}
    print(f"REAL-WORLD EVALUATION  ({len(df):,} messages, threshold 0.5, model {models.metrics['model_version']})")
    show("overall", overall)
    for lang, m in per_lang.items():
        show(lang, m)
    df["err"] = (df["prob"] - df["label"]).abs()
    wrong = df[df["pred"] != df["label"]].sort_values("err", ascending=False).head(10)
    mistakes = []
    print("\n10 most confident mistakes:")
    for _, r in wrong.iterrows():
        from app.features import mask_text
        txt = mask_text(str(r["text"]))[:120]
        mistakes.append({"text": txt, "label": int(r["label"]), "probability": round(float(r["prob"]), 4),
                         "language": r["language"]})
        print(f"  label={r['label']} p={r['prob']:.2f} [{r['language']}] {txt}")
    out = {"file": Path(a.file).name, "evaluated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "model_version": models.metrics["model_version"], "threshold": 0.5, "overall": overall,
           "per_language": per_lang, "top_mistakes": mistakes}
    path = Path(a.models_dir) / "real_eval.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nsaved {path}")


if __name__ == "__main__":
    main()
