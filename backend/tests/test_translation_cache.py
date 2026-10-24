"""Translation cache for the evaluation scripts: only uncached texts are translated; changed model/settings invalidate."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ml"))
from evaluate_language import evaluate  # noqa: E402

from app.analyzer import Models  # noqa: E402
from app.translation_cache import TranslationCache, cache_for  # noqa: E402
from app.translator import TranslatorService  # noqa: E402

HI = {"आपका बैंक खाता आज बंद हो जाएगा। तुरंत KYC अपडेट करें": "Your bank account will be blocked today. Update KYC immediately",
      "कल सुबह दस बजे कक्षा है": "There is class tomorrow at ten in the morning"}


class FakeBatch:
    """Stands in for IndicTrans2Translator: counts what actually reaches the 'model'."""
    name = "fake-model"

    def __init__(self, revision="r1", beams=5):
        self.fingerprint = {"model": "fake-model", "revision": revision, "gen": {"num_beams": beams}}
        self.seen: list[str] = []

    def translate_many(self, texts, lang, batch=4):
        self.seen += texts
        return [HI.get(t, "translated: " + t) for t in texts]

    def translate(self, text, lang):
        return self.translate_many([text], lang)[0]


def test_only_uncached_texts_are_translated_and_cache_survives_restart(tmp_path):
    f = tmp_path / "tc.jsonl"
    real = FakeBatch()
    c1 = cache_for(real, f)
    texts = list(HI) + [list(HI)[0]]                       # a duplicate inside one call
    out = c1.translate_many(real, texts, "hi")
    assert out[0] == out[2] == HI[texts[0]] and len(real.seen) == 2   # duplicate translated once

    real2 = FakeBatch()                                     # "new process": reload from disk
    c2 = cache_for(real2, f)
    assert c2.translate_many(real2, list(HI) + ["एक नया संदेश"], "hi")[:2] == list(HI.values())
    assert real2.seen == ["एक नया संदेश"]                  # only the new text reached the model
    assert c2.hits == 2 and c2.misses == 1


def test_changed_model_or_settings_invalidate_but_do_not_delete(tmp_path):
    f = tmp_path / "tc.jsonl"
    old = FakeBatch(revision="r1")
    cache_for(old, f).translate_many(old, list(HI), "hi")

    new_rev = FakeBatch(revision="r2")                      # model updated on the hub
    c = cache_for(new_rev, f)
    assert c.stale == 2 and not c.entries
    c.translate_many(new_rev, list(HI), "hi")
    assert len(new_rev.seen) == 2                           # translated again, nothing served from r1
    assert "older entries ignored" in c.summary()

    new_beams = FakeBatch(revision="r2", beams=1)           # generation setting changed
    c = cache_for(new_beams, f)
    c.translate_many(new_beams, list(HI), "hi")
    assert len(new_beams.seen) == 2

    back = FakeBatch(revision="r1")                         # the original settings come back: old entries are valid
    c = cache_for(back, f)
    c.translate_many(back, list(HI), "hi")
    assert back.seen == [] and c.stale > 0


def test_language_is_part_of_the_key(tmp_path):
    real = FakeBatch()
    c = cache_for(real, tmp_path / "tc.jsonl")
    c.translate_many(real, ["ಹಲೋ"], "kn")
    c.translate_many(real, ["ಹಲೋ"], "hi")
    assert len(real.seen) == 2


def test_file_has_no_source_text_and_tolerates_a_cut_off_line(tmp_path):
    f = tmp_path / "tc.jsonl"
    real = FakeBatch()
    cache_for(real, f).translate_many(real, list(HI), "hi")
    raw = f.read_text(encoding="utf-8")
    for source in HI:
        assert source not in raw                            # only hashes and the English output are stored
    f.write_text(raw + '{"k": "abc", "fp": "x", "lang": "hi", "en": "cut o', encoding="utf-8")
    again = FakeBatch()
    c = cache_for(again, f)
    c.translate_many(again, list(HI), "hi")
    assert again.seen == []                                 # good lines still used, broken line ignored


def test_evaluate_reuses_cache_and_normalises_text(tmp_path):
    f = tmp_path / "tc.jsonl"
    real = FakeBatch()
    svc = TranslatorService("none")
    svc.use(real)
    # trailing space + decomposed form: analyze() normalises, the cache must look up the same text
    rows = [(list(HI)[0] + "  \n", 1), (list(HI)[1], 0)]
    df = pd.DataFrame(rows, columns=["text", "label"])
    models = Models.load()
    first = evaluate(models, df, "hi", svc, log=lambda *_: None, cache=cache_for(real, f))
    assert first["rows_used"] == 2 and len(real.seen) == 2

    real.seen.clear()
    second = evaluate(models, df, "hi", svc, log=lambda *_: None, cache=cache_for(real, f))
    assert real.seen == []                                  # nothing translated the second time
    assert second["metrics"] == first["metrics"]
