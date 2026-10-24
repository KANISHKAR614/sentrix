"""Full-pipeline before/after measurements (text model + URL model + rules + final score) on fixed test files.

Results are kept per test set and per stage in models/pipeline_eval.json, so a design change can be compared with
the state before it on exactly the same rows:
  english_test  data/eval/en_test_split.csv        the held-out 20% English split (same rows as metrics.json)
  hindi_test    data/eval/hi_multilingual_spam.csv the 1,164-row Hindi set (translate-then-analyse)
  indian_ham    data/indian_ham_test.csv            genuine Indian messages -> false-positive rate

Usage:  python ml/evaluate_pipeline.py --set english_test --stage before
        python ml/evaluate_pipeline.py --set hindi_test --stage after_scoring
--copy-hindi-from-language-eval records the existing models/language_eval.json Hindi run as a stage instead of
re-running it (same model, scoring and rows).
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.analyzer import Models  # noqa: E402
from app.translation_cache import cache_for  # noqa: E402
from app.translator import TranslatorService  # noqa: E402
from evaluate_language import THRESHOLD, evaluate, load_labelled  # noqa: E402

SETS = {
    "english_test": ("en", ROOT / "data" / "eval" / "en_test_split.csv"),
    "hindi_test": ("hi", ROOT / "data" / "eval" / "hi_multilingual_spam.csv"),
    "indian_ham": (None, ROOT / "data" / "indian_ham_test.csv"),  # mixed languages: each row in its own script
}
STAGES = ["before", "after_scoring", "after_translate_train"]


def fp_rate(m: dict) -> float | None:
    (tn, fp), _ = m["confusion_matrix"]
    return round(fp / (tn + fp), 4) if tn + fp else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", required=True, choices=list(SETS))
    ap.add_argument("--stage", choices=STAGES, help="one stage (or use --all-stages)")
    ap.add_argument("--all-stages", action="store_true",
                    help="before = backed-up pre-3B models + max rule, after_scoring = same models + combined score, "
                         "after_translate_train = current models + combined score")
    ap.add_argument("--file", help="override the test file")
    ap.add_argument("--models-dir", default=str(ROOT / "models"))
    ap.add_argument("--out", default=str(ROOT / "models" / "pipeline_eval.json"))
    ap.add_argument("--copy-hindi-from-language-eval", action="store_true")
    ap.add_argument("--no-translation-cache", action="store_true", help="translate everything again")
    ap.add_argument("--scoring", choices=["combined", "max"], default=None,
                    help="final-score rule (default: max for --stage before, combined otherwise)")
    a = ap.parse_args()
    if not a.stage and not a.all_stages:
        ap.error("give --stage or --all-stages")
    out = Path(a.out)
    if a.all_stages:
        before_dir = _before_models_dir(out)
        plan = [("before", before_dir, "max"), ("after_scoring", before_dir, "combined"),
                ("after_translate_train", Path(a.models_dir), "combined")]
    else:
        plan = [(a.stage, Path(a.models_dir), a.scoring or ("max" if a.stage == "before" else "combined"))]
    for stage, models_dir, scoring_rule in plan:
        run_stage(a, stage, models_dir, scoring_rule, out)


def _before_models_dir(out: Path) -> Path:
    """The backed-up models that produced the English 'before' numbers (models_backup/<version>/)."""
    pe = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    version = pe.get("english_test", {}).get("stages", {}).get("before", {}).get("model_version")
    d = ROOT / "models_backup" / str(version)
    if not version or not (d / "text_lr.joblib").exists():
        sys.exit(f"pre-3B model backup not found ({d}); run single stages with --models-dir instead")
    return d


def run_stage(a, stage: str, models_dir: Path, scoring_rule: str, out: Path) -> None:
    lang, path = SETS[a.set]
    path = Path(a.file) if a.file else path
    models = Models.load(models_dir)
    print(f"== {a.set} / {stage}: models {models.metrics.get('model_version')}, scoring {scoring_rule}")

    if a.copy_hindi_from_language_eval:
        src = json.loads((models_dir / "language_eval.json").read_text(encoding="utf-8"))["hi"]
        res = {k: src[k] for k in ("rows_in_file", "rows_used", "rows_skipped_other_script", "label_counts", "metrics")}
        res["note"] = f"copied from language_eval.json (run {src['evaluated_at']})"
    else:
        if not path.exists():
            sys.exit(f"{path} not found")
        df = load_labelled(path)
        translator = TranslatorService("none" if df.empty else None)  # no model load for an empty file
        translator.start(background=False)
        cache = None if a.no_translation_cache or translator.status != "ready" else cache_for(translator.translator)
        if lang is None:  # every row in whatever script it is written in
            from app.script_detect import detect_language
            parts = []
            for code, g in df.groupby(df["text"].map(detect_language)):
                parts.append(evaluate(models, g.reset_index(drop=True), code, translator, log=print,
                                      combine=scoring_rule, cache=cache))
            res = _merge(parts, len(df))
        else:
            ck = ROOT / "models" / f"pipeline_{a.set}_{stage}.checkpoint.jsonl"
            res = evaluate(models, df, lang, translator, log=print, checkpoint=ck, combine=scoring_rule, cache=cache)
            ck.unlink(missing_ok=True)
        if cache:
            print("  " + cache.summary())

    if a.set == "indian_ham":
        # real messages from people's phones: keep the numbers, never the text, in a file that may be published
        res["top_mistakes"] = []
        res["texts_not_stored"] = True
    m = res["metrics"]
    entry = {**res, "fp_rate": fp_rate(m) if m else None, "threshold": THRESHOLD, "scoring": scoring_rule,
             "model_version": models.metrics.get("model_version"),
             "evaluated_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    allres = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    allres.setdefault(a.set, {"file": path.name, "stages": {}})["stages"][stage] = entry
    tmp = out.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(allres, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(out)
    if m:
        print(f"{a.set} / {stage}: n={m['n']} precision {m['precision']:.3f} recall {m['recall']:.3f} "
              f"f1 {m['f1']:.3f} FP-rate {entry['fp_rate']} confusion {m['confusion_matrix']}")
    print(f"saved {out}")


def _merge(parts: list[dict], rows_in_file: int) -> dict:
    """Combine per-script results of a mixed-language file into one confusion matrix."""
    from train import metrics
    y, p = [], []
    for r in parts:
        (tn, fp), (fn, tp) = r["metrics"]["confusion_matrix"]
        y += [0] * (tn + fp) + [1] * (fn + tp)
        p += [0] * tn + [1] * fp + [0] * fn + [1] * tp
    return {"rows_in_file": rows_in_file, "rows_used": len(y), "rows_skipped_other_script": 0,
            "label_counts": {"legit": y.count(0), "scam": y.count(1)}, "metrics": metrics(y, p) if y else {},
            "top_mistakes": [mm for r in parts for mm in r["top_mistakes"]][:10]}


if __name__ == "__main__":
    main()
