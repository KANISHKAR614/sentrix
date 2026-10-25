"""Pluggable Indic -> English translation for translate-then-analyse.

TRANSLATOR=indictrans2 (default)  AI4Bharat IndicTrans2 indic->en distilled 200M (Hugging Face, gated: needs HF_TOKEN)
TRANSLATOR=none                   no translation; non-English messages get a clear error (Tamil keeps its rule mode)

The model loads once, in a background thread at startup, so the API answers English requests while it loads.
Install the optional dependencies with:  pip install -r requirements-translate.txt
"""
from __future__ import annotations

import os
import re
import threading
from collections import OrderedDict
from typing import Protocol

MODEL_NAME = "ai4bharat/indictrans2-indic-en-dist-200M"
# FLORES-200 tags used by IndicTrans2
FLORES = {"ta": "tam_Taml", "kn": "kan_Knda", "hi": "hin_Deva", "ml": "mal_Mlym", "te": "tel_Telu"}
TARGET = "eng_Latn"
BATCH = 8
MAX_TOKENS = 256
MEMO_SIZE = 256  # recent translations kept in memory (LRU), so a repeated message costs nothing
# generation settings; part of the translation fingerprint, so changing them invalidates cached translations
GEN_KWARGS = dict(min_length=0, max_length=MAX_TOKENS, num_beams=5, num_return_sequences=1)
_SENTENCE_END = re.compile(r"(?<=[.!?।॥])\s+|\n+")


class TranslationError(Exception):
    pass


class Translator(Protocol):
    name: str

    def translate(self, text: str, lang: str) -> str: ...


class IndicTrans2Translator:
    name = MODEL_NAME

    def __init__(self) -> None:
        # imported here so the API runs without the optional dependencies
        import torch
        from IndicTransToolkit.processor import IndicProcessor
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        token = os.environ.get("HF_TOKEN") or None
        self._torch = torch
        self.tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME, trust_remote_code=True, token=token)
        self.model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME, trust_remote_code=True, token=token)
        self.model.eval()  # CPU, float32: float16 is slow or unsupported on CPU
        self.use_cache = _install_legacy_cache_shim(self.model)
        self.processor = IndicProcessor(inference=True)
        self._lock = threading.Lock()  # one generate() at a time; torch already uses every core
        self._memo: OrderedDict[tuple[str, str], str] = OrderedDict()
        self._memo_lock = threading.Lock()

    @property
    def fingerprint(self) -> dict:
        """Everything that can change a translation. translation_cache.py keys cached results on this."""
        import importlib.metadata as md

        import transformers

        return {"model": MODEL_NAME, "revision": getattr(self.model.config, "_commit_hash", None) or "unknown",
                "flores": FLORES, "target": TARGET, "gen": GEN_KWARGS, "sentence_split": _SENTENCE_END.pattern,
                "dtype": "float32", "transformers": transformers.__version__,
                "indictranstoolkit": md.version("IndicTransToolkit")}

    def translate(self, text: str, lang: str) -> str:
        key = (lang, text)
        with self._memo_lock:
            if key in self._memo:
                self._memo.move_to_end(key)
                return self._memo[key]
        out = self.translate_many([text], lang)[0]
        with self._memo_lock:
            self._memo[key] = out
            while len(self._memo) > MEMO_SIZE:
                self._memo.popitem(last=False)
        return out

    def translate_many(self, texts: list[str], lang: str, batch: int = BATCH) -> list[str]:
        """Translate several messages at once: sentences from all of them are length-sorted and batched,
        which is much faster on CPU than one message at a time (used by ml/evaluate_language.py)."""
        if lang not in FLORES:
            raise TranslationError(f"unsupported language {lang!r}")
        pieces = [(i, s.strip()) for i, t in enumerate(texts) for s in _SENTENCE_END.split(t) if s and s.strip()]
        order = sorted(range(len(pieces)), key=lambda k: len(pieces[k][1]))
        done: dict[int, str] = {}
        with self._lock, self._torch.inference_mode():
            for start in range(0, len(order), batch):
                idx = order[start:start + batch]
                chunk = [pieces[k][1] for k in idx]
                prepared = self.processor.preprocess_batch(chunk, src_lang=FLORES[lang], tgt_lang=TARGET)
                inputs = self.tokenizer(prepared, truncation=True, max_length=MAX_TOKENS, padding="longest",
                                        return_tensors="pt", return_attention_mask=True)
                ids = self._generate(inputs)
                decoded = self.tokenizer.batch_decode(ids, skip_special_tokens=True,
                                                      clean_up_tokenization_spaces=True)
                for k, out in zip(idx, self.processor.postprocess_batch(decoded, lang=TARGET)):
                    done[k] = out.strip()
        joined: list[list[str]] = [[] for _ in texts]
        for k, (i, _) in enumerate(pieces):  # pieces are in original order
            if done.get(k):
                joined[i].append(done[k])
        return [" ".join(parts) for parts in joined]


    def _generate(self, inputs):
        kw = GEN_KWARGS
        if self.use_cache:
            try:
                return self.model.generate(**inputs, use_cache=True, **kw)
            except Exception as e:  # shim no longer matches this transformers version: stay correct, just slower
                print(f"[SENTRIX] translator: KV cache failed ({type(e).__name__}: {e}); continuing without it")
                self.use_cache = False
        return self.model.generate(**inputs, use_cache=False, **kw)


def _install_legacy_cache_shim(model) -> bool:
    """The model's remote code (modeling_indictrans.py) only understands the old tuple KV cache, but
    transformers 4.4x+ starts generation with an empty Cache object, which crashes it. Hand the model None /
    tuples instead. Verified: identical translations, ~6x faster on CPU than use_cache=False."""
    try:
        from transformers.cache_utils import Cache
    except ImportError:
        return True  # old transformers: tuples are the default already
    original = model.prepare_inputs_for_generation

    def prepare(decoder_input_ids, past_key_values=None, **kwargs):
        if isinstance(past_key_values, Cache):
            past_key_values = past_key_values.to_legacy_cache() if past_key_values.get_seq_length() > 0 else None
        return original(decoder_input_ids, past_key_values=past_key_values, **kwargs)

    model.prepare_inputs_for_generation = prepare
    return True


class CachedTranslator:
    """Serves translations computed in advance (e.g. by translate_many) through the Translator interface."""

    def __init__(self, name: str, cache: dict[tuple[str, str], str]):
        self.name, self.cache = name, cache

    def translate(self, text: str, lang: str) -> str:
        try:
            return self.cache[(text, lang)]
        except KeyError as e:
            raise TranslationError("no cached translation for this text") from e


class TranslatorService:
    """Holds the configured translator and its load status: disabled | loading | ready | failed."""

    def __init__(self, kind: str | None = None) -> None:
        self.kind = (kind or os.environ.get("TRANSLATOR", "indictrans2")).strip().lower()
        self.status = "disabled" if self.kind == "none" else "loading"
        self.reason = "TRANSLATOR=none" if self.kind == "none" else ""
        self.translator: Translator | None = None

    @property
    def name(self) -> str | None:
        return self.translator.name if self.translator else None

    def start(self, background: bool = True) -> None:
        if self.kind == "none":
            return
        if self.kind != "indictrans2":
            self.status, self.reason = "failed", f"unknown TRANSLATOR={self.kind!r} (use indictrans2 or none)"
            print(f"[SENTRIX] translator: {self.reason}")
            return
        if background:
            threading.Thread(target=self._load, name="translator-load", daemon=True).start()
        else:
            self._load()

    def _load(self) -> None:
        print(f"[SENTRIX] translator: loading {MODEL_NAME} (first run downloads ~0.9 GB) ...")
        try:
            loaded = IndicTrans2Translator()
            try:  # one throw-away translation, so the first real request does not pay for the start-up work
                loaded.translate_many(["नमस्ते"], "hi")
            except Exception:
                pass
            self.translator = loaded
            self.status = "ready"
            print("[SENTRIX] translator: ready")
        except ImportError as e:
            self.status = "failed"
            self.reason = f"missing package ({e.name}); run: pip install -r requirements-translate.txt"
        except Exception as e:  # download / auth / model errors
            self.status = "failed"
            self.reason = f"{type(e).__name__}: {str(e)[:300]}"
        if self.status == "failed":
            print(f"[SENTRIX] translator: NOT available – {self.reason}")

    def use(self, translator: Translator) -> None:
        """Inject a ready translator (tests, or another implementation)."""
        self.translator, self.status, self.reason = translator, "ready", ""
