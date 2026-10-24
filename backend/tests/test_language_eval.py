"""ml/evaluate_language.py: counting, translation path and output shape (fake translator, no model download)."""
import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ml"))
from evaluate_language import evaluate  # noqa: E402

from app.analyzer import Models  # noqa: E402
from app.main import app  # noqa: E402
from app.translator import TranslatorService  # noqa: E402

ROWS = [
    ("आपका बैंक खाता आज बंद हो जाएगा। तुरंत KYC अपडेट करें", 1, "Your bank account will be blocked today. Update KYC immediately"),
    ("कल सुबह दस बजे कक्षा है", 0, "There is class tomorrow at ten in the morning"),
    ("See you at lunch", 0, None),  # English row: skipped when evaluating Hindi
]


class Fake:
    name = "fake"

    def translate(self, text, lang):
        return {r[0]: r[2] for r in ROWS}[text]


def test_evaluate_hindi_counts_and_metrics():
    svc = TranslatorService("none")
    svc.use(Fake())
    df = pd.DataFrame([(t, y) for t, y, _ in ROWS], columns=["text", "label"])
    res = evaluate(Models.load(), df, "hi", svc, log=lambda *_: None)
    assert res["rows_in_file"] == 3 and res["rows_used"] == 2 and res["rows_skipped_other_script"] == 1
    assert res["label_counts"] == {"legit": 1, "scam": 1}
    m = res["metrics"]
    assert m["n"] == 2 and len(m["confusion_matrix"]) == 2
    assert {"precision", "recall", "f1", "accuracy"} <= set(m)


def test_metrics_endpoint_has_language_eval():
    with TestClient(app) as c:
        body = c.get("/api/metrics").json()
    assert isinstance(body["language_eval"], dict)


def test_checkpoint_resume_and_stale(tmp_path):
    svc = TranslatorService("none")
    fake = Fake()
    calls = []
    fake.translate = lambda text, lang: calls.append(text) or {r[0]: r[2] for r in ROWS}[text]
    svc.use(fake)
    df = pd.DataFrame([(t, y) for t, y, _ in ROWS], columns=["text", "label"])
    ck = tmp_path / "ck.jsonl"
    models = Models.load()
    first = evaluate(models, df, "hi", svc, log=lambda *_: None, checkpoint=ck, chunk=1)
    assert len(calls) == 2 and ck.exists()

    calls.clear()  # second run: everything comes from the checkpoint, nothing is re-translated
    logs = []
    again = evaluate(models, df, "hi", svc, log=logs.append, checkpoint=ck, chunk=1)
    assert calls == [] and again["metrics"] == first["metrics"]
    assert any("resumed from checkpoint: 2/2" in m for m in logs)

    # a changed row (different text at the same index) is re-scored, not taken from the checkpoint
    df2 = df.copy()
    df2.loc[1, "text"] = "कल शाम पाँच बजे बैठक है"
    fake.translate = lambda text, lang: calls.append(text) or "There is a meeting tomorrow at five in the evening"
    evaluate(models, df2, "hi", svc, log=lambda *_: None, checkpoint=ck, chunk=1)
    assert calls == ["कल शाम पाँच बजे बैठक है"]

    # a checkpoint written for another run is set aside instead of reused
    ck.write_text('{"meta": {"lang": "ta"}}\n{"i": 0, "h": "x", "p": 0.9}\n', encoding="utf-8")
    calls.clear()
    fake.translate = lambda text, lang: calls.append(text) or {r[0]: r[2] for r in ROWS}[text]
    evaluate(models, df, "hi", svc, log=lambda *_: None, checkpoint=ck, chunk=1)
    assert len(calls) == 2 and (tmp_path / "ck.stale.jsonl").exists()
