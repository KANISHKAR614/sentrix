"""Evaluate the Shopping Scam Check on REAL labelled offers in data/shopping_test/{fake,genuine}/.

Every file goes through the same path as the app (/api/extract reader -> link analysis -> check_offer). Results go to
models/shopping_eval.json (counts and per-file verdicts by file name only; no text). Precision / recall / F1 are only
reported when each class has at least MIN_PER_CLASS files; until then /metrics shows how many there are.
Positive class = fake. Two cut-offs are reported: verdict "fake" only, and "fake" or "careful".

Usage: python ml/evaluate_shopping.py [--dir data/shopping_test]
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.analyzer import MAX_URLS, Models, analyze_url  # noqa: E402
from app.extract import extract  # noqa: E402
from app.features import find_urls  # noqa: E402
from app.shopping import WEIGHTS, check_offer  # noqa: E402

MIN_PER_CLASS = 30
EXTS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".txt"}
OUT = ROOT / "models" / "shopping_eval.json"


def prf(rows: list[dict], positive: set[str]) -> dict:
    tp = sum(r["label"] == "fake" and r["verdict"] in positive for r in rows)
    fp = sum(r["label"] == "genuine" and r["verdict"] in positive for r in rows)
    fn = sum(r["label"] == "fake" and r["verdict"] not in positive for r in rows)
    tn = len(rows) - tp - fp - fn
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return {"precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / (p + r), 3) if p + r else 0.0,
            "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn}}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=ROOT / "data" / "shopping_test")
    args = ap.parse_args()
    models = Models.load()
    rows = []
    for label in ("fake", "genuine"):
        for f in sorted((args.dir / label).glob("*")):
            if f.suffix.lower() not in EXTS or f.name.endswith(".url"):
                continue
            text = extract(f.read_bytes(), f.name)["text"]
            side = f.with_suffix(".url")
            url = side.read_text(encoding="utf-8").strip() if side.exists() else ""
            links = list(dict.fromkeys(find_urls(text)[:MAX_URLS] + ([url] if url else [])))
            res = check_offer(text + ("\n" + url if url else ""), [analyze_url(models, u) for u in links])
            rows.append({"file": f.name, "label": label, "verdict": res["verdict"], "score": res["score"],
                         "price_read": res["price"] is not None and not res["price_unclear"]})
            print(f"{label:8} {f.name:30} -> {res['verdict']:8} {res['score']:5}")
    n_fake = sum(r["label"] == "fake" for r in rows)
    n_gen = len(rows) - n_fake
    out = {"checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "n_fake": n_fake,
           "n_genuine": n_gen, "min_per_class": MIN_PER_CLASS, "weights": WEIGHTS, "files": rows,
           "status": "ok" if min(n_fake, n_gen) >= MIN_PER_CLASS else "insufficient",
           "note": "the weights were fixed after looking at the first 5 genuine screenshots"}
    if out["status"] == "ok":
        out["fake_only"] = prf(rows, {"fake"})
        out["fake_or_careful"] = prf(rows, {"fake", "careful"})
    else:
        print(f"Not enough examples for precision/recall: {n_fake} fake, {n_gen} genuine (need {MIN_PER_CLASS} each).")
    OUT.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
