"""Evaluate translate-then-analyse on a labelled CSV in ONE language, without training on it.

The CSV needs columns text,label (1 = scam, 0 = legit). Every row goes through the live pipeline
(script detection -> IndicTrans2 translation -> English text model + URL model -> final probability).
Rows whose script is not --lang are skipped and counted. Results are merged into models/language_eval.json,
which /api/metrics serves and the /metrics page shows in the "Language support" table.

Usage:
  python ml/evaluate_language.py --lang hi --file data/eval/hi_multilingual_spam.csv \\
      --compare-file data/eval/hi_multilingual_spam_en.csv --source "Kaggle Multilingual Spam Data (Hindi)"
--compare-file: the English originals of the same rows (same order); scored without translation as a baseline.
"""
from __future__ import annotations

import argparse
import gc
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.analyzer import Models, TranslationUnavailable, analyze  # noqa: E402
from app.features import mask_text  # noqa: E402
from app.main import STATE  # noqa: E402,F401  (importing app.main also reads backend/.env)
from app.script_detect import SCRIPTS, detect_language  # noqa: E402
from app.translation_cache import TranslationCache, cache_for, normalise  # noqa: E402
from app.translator import CachedTranslator, TranslatorService  # noqa: E402
from common import read_any  # noqa: E402
from train import metrics  # noqa: E402

THRESHOLD = 0.5  # same binarisation as ml/evaluate_real.py
LANGS = ["en", *SCRIPTS]


def load_labelled(path: Path) -> pd.DataFrame:
    df = read_any(path)
    if not {"text", "label"} <= set(df.columns):
        sys.exit(f"{path} needs columns text,label")
    df = df.dropna(subset=["text", "label"]).reset_index(drop=True)
    df["text"] = df["text"].astype(str).str.slice(0, 5000)
    df["label"] = df["label"].astype(int)
    return df


def _rss_mb() -> int:
    try:
        for line in open("/proc/self/status"):
            if line.startswith("VmRSS:"):
                return int(line.split()[1]) // 1024
    except OSError:
        pass
    return -1


def _hms(sec: float) -> str:
    sec = int(max(sec, 0))
    return f"{sec // 3600}h{sec % 3600 // 60:02d}m" if sec >= 3600 else f"{sec // 60}m{sec % 60:02d}s"


def _text_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:16]


class Checkpoint:
    """Append-only JSONL of finished rows, so an interrupted run resumes where it stopped.
    The first line records lang / file / model; a checkpoint for anything else is set aside, not reused."""

    def __init__(self, path: Path | None, meta: dict):
        self.path, self.meta, self.done = path, meta, {}
        if path is None or not path.exists():
            return
        lines = path.read_text(encoding="utf-8").splitlines()
        try:
            head = json.loads(lines[0])["meta"] if lines else None
        except (ValueError, KeyError):
            head = None
        if head != meta:
            stale = path.with_suffix(".stale.jsonl")
            path.replace(stale)
            print(f"  checkpoint was for a different run -> moved to {stale.name}, starting fresh")
            return
        for line in lines[1:]:
            try:  # a line cut off by a crash is simply recomputed
                r = json.loads(line)
                self.done[int(r["i"])] = (r["h"], float(r["p"]))
            except (ValueError, KeyError):
                continue

    def get(self, i: int, text: str) -> float | None:
        hit = self.done.get(i)
        return hit[1] if hit and hit[0] == _text_hash(text) else None

    def add(self, rows: list[tuple[int, str, float]]) -> None:
        for i, text, p in rows:
            self.done[i] = (_text_hash(text), p)
        if self.path is None:
            return
        new = not self.path.exists()
        with self.path.open("a", encoding="utf-8") as f:
            if new:
                f.write(json.dumps({"meta": self.meta}) + "\n")
            for i, text, p in rows:
                f.write(json.dumps({"i": i, "h": _text_hash(text), "p": round(p, 6)}) + "\n")
            f.flush()
            os.fsync(f.fileno())


def evaluate(models: Models, df: pd.DataFrame, lang: str, translator: TranslatorService | None,
             batch: int = 4, chunk: int = 8, log=print, checkpoint: Path | None = None,
             progress_every: int = 50, combine: str = "combined", cache: TranslationCache | None = None) -> dict:
    """Score the rows of df written in `lang`, a few messages at a time (bounded memory), resuming from
    `checkpoint` if given. Returns metrics, counts and the most confident mistakes."""
    df = df.copy()
    df["detected"] = df["text"].map(detect_language)
    used = df[df["detected"] == lang].copy()
    skipped = int(len(df) - len(used))
    real = translator.translator if (lang != "en" and translator is not None and translator.status == "ready") else None
    ck = Checkpoint(checkpoint, {"lang": lang, "rows": int(len(df)), "model": models.metrics.get("model_version"),
                                 "translator": getattr(real, "name", None), "combine": combine})
    probs: dict[int, float] = {}
    todo = []
    for i, text in zip(used.index, used["text"]):
        p = ck.get(int(i), text)
        if p is None:
            todo.append(int(i))
        else:
            probs[int(i)] = p
    if probs:
        log(f"  resumed from checkpoint: {len(probs)}/{len(used)} rows already scored")
    total, t0, done_now, next_report = len(used), time.time(), 0, len(probs) + progress_every
    for start in range(0, len(todo), chunk):
        idx = todo[start:start + chunk]
        texts = [used.at[i, "text"] for i in idx]
        svc = translator
        if real is not None and hasattr(real, "translate_many"):
            # only texts without a cached translation reach the model; analyze() looks up the normalised text
            norm = [normalise(t) for t in texts]
            outs = (cache or TranslationCache(None, {"model": real.name})).translate_many(real, norm, lang, batch=batch)
            svc = TranslatorService("none")
            svc.use(CachedTranslator(real.name, {(t, lang): o for t, o in zip(norm, outs)}))
        scored = [(i, t, analyze(models, t, translator=svc, combine=combine)["probability"]) for i, t in zip(idx, texts)]
        ck.add(scored)
        probs.update({i: p for i, _, p in scored})
        done_now += len(idx)
        del svc, scored
        gc.collect()
        if len(probs) >= next_report or len(probs) == total:
            rate = (time.time() - t0) / max(done_now, 1)
            log(f"  {len(probs):>5}/{total} rows  {rate:.2f}s/row  elapsed {_hms(time.time() - t0)}  "
                f"ETA {_hms(rate * (total - len(probs)))}  RSS {_rss_mb()} MB"
                + (f"  cache {cache.hits} hit / {cache.misses} new" if cache else ""))
            next_report = (len(probs) // progress_every + 1) * progress_every
    used["prob"] = [probs[int(i)] for i in used.index]
    used["pred"] = (used["prob"] >= THRESHOLD).astype(int)
    used["err"] = (used["prob"] - used["label"]).abs()
    wrong = used[used["pred"] != used["label"]].sort_values("err", ascending=False).head(10)
    return {
        "rows_in_file": int(len(df)), "rows_used": int(len(used)), "rows_skipped_other_script": skipped,
        "label_counts": {"legit": int((used["label"] == 0).sum()), "scam": int((used["label"] == 1).sum())},
        "metrics": metrics(used["label"], used["pred"]),
        "top_mistakes": [{"text": mask_text(r["text"])[:160], "label": int(r["label"]),
                          "probability": round(float(r["prob"]), 4)} for _, r in wrong.iterrows()],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, choices=LANGS)
    ap.add_argument("--file", required=True)
    ap.add_argument("--compare-file", help="English originals of the same rows (baseline without translation)")
    ap.add_argument("--source", default="", help="where the data comes from (shown on /metrics)")
    ap.add_argument("--models-dir", default=str(ROOT / "models"))
    ap.add_argument("--batch", type=int, default=4, help="sentences per translation batch (memory)")
    ap.add_argument("--chunk", type=int, default=8, help="messages translated + scored per step (memory)")
    ap.add_argument("--threads", type=int, default=0, help="torch CPU threads (0 = torch default)")
    ap.add_argument("--checkpoint", help="resume file (default: <models-dir>/language_eval_<lang>.checkpoint.jsonl)")
    ap.add_argument("--fresh", action="store_true", help="ignore an existing checkpoint")
    ap.add_argument("--no-translation-cache", action="store_true",
                    help="translate everything again (default: reuse data/eval/translation_cache.jsonl)")
    a = ap.parse_args()

    models_dir = Path(a.models_dir)
    if a.threads:
        import torch
        torch.set_num_threads(a.threads)
    models = Models.load(models_dir)
    translator = None
    if a.lang != "en":
        translator = TranslatorService()
        translator.start(background=False)
        if translator.status != "ready" and a.lang != "ta":
            sys.exit(f"translator not available ({translator.reason}); install requirements-translate.txt "
                     "and set TRANSLATOR=indictrans2")

    path = Path(a.file)
    ck_path = Path(a.checkpoint) if a.checkpoint else models_dir / f"language_eval_{a.lang}.checkpoint.jsonl"
    if a.fresh and ck_path.exists():
        ck_path.unlink()
    print(f"EVALUATING {a.lang} on {path.name} (threshold {THRESHOLD}, model {models.metrics['model_version']})")
    try:
        cache = None if a.no_translation_cache or not translator or translator.status != "ready" \
            else cache_for(translator.translator)
        res = evaluate(models, load_labelled(path), a.lang, translator, batch=a.batch, chunk=a.chunk,
                       checkpoint=ck_path, cache=cache)
        if cache:
            print("  " + cache.summary())
    except TranslationUnavailable as e:
        sys.exit(f"translation failed: {e}")
    m = res["metrics"]
    if not m:
        sys.exit(f"no rows in {a.lang} script were found in {path}")
    print(f"  rows used {res['rows_used']} (skipped, other script: {res['rows_skipped_other_script']})  "
          f"precision {m['precision']:.3f}  recall {m['recall']:.3f}  f1 {m['f1']:.3f}  "
          f"confusion [[TN,FP],[FN,TP]] {m['confusion_matrix']}")

    baseline = None
    if a.compare_file:
        en_df = load_labelled(Path(a.compare_file))
        src_df = load_labelled(path)
        keep = src_df["text"].map(detect_language) == a.lang  # baseline on exactly the rows that were used
        if len(en_df) == len(src_df):
            en_df = en_df[keep.values]
        b = evaluate(models, en_df, "en", None)
        baseline = {"file": Path(a.compare_file).name, "rows_used": b["rows_used"], "metrics": b["metrics"]}
        bm = b["metrics"]
        print(f"  English originals (no translation): precision {bm['precision']:.3f}  recall {bm['recall']:.3f}  "
              f"f1 {bm['f1']:.3f}  confusion {bm['confusion_matrix']}")

    sidecar = path.with_suffix(".json")
    info = json.loads(sidecar.read_text(encoding="utf-8")) if sidecar.exists() else {}
    entry = {"lang": a.lang, "file": path.name, "source": a.source or info.get("source", ""),
             "caveat": info.get("caveat", ""), "caveat_id": info.get("caveat_id", ""),
             "source_id": info.get("source_id", ""), "dataset_build": {k: v for k, v in info.items() if k not in ("source", "caveat", "caveat_id", "source_id")},
             "evaluated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
             "model_version": models.metrics["model_version"],
             "translator": translator.name if translator and translator.status == "ready" else None,
             "threshold": THRESHOLD, **res, "english_baseline": baseline}
    out = models_dir / "language_eval.json"
    allres = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    allres[a.lang] = entry
    tmp = out.with_suffix(".json.tmp")  # atomic: a crash never leaves a half-written file
    tmp.write_text(json.dumps(allres, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(out)
    ck_path.unlink(missing_ok=True)
    print(f"saved {out}")


if __name__ == "__main__":
    main()
