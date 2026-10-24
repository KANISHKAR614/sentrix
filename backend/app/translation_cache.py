"""On-disk cache of translations for the evaluation scripts (data/eval/translation_cache.jsonl).

Key = sha256(translator fingerprint, language, exact text). The fingerprint (model name + revision, generation settings,
sentence splitting, tags, library versions – see IndicTrans2Translator.fingerprint) changes whenever a translation could
change, so entries written under other settings are simply never served. Only texts without a cached translation reach
the translator. The file stores the key and the English text, never the source text. It lives under data/ (git-ignored).
"""
from __future__ import annotations

import hashlib
import json
import os
import time
import unicodedata
from pathlib import Path

DEFAULT_PATH = Path(__file__).resolve().parents[1] / "data" / "eval" / "translation_cache.jsonl"


def normalise(text: str) -> str:
    """The form analyze() works on (NFC, stripped) – cache keys and lookups must use the same form."""
    return unicodedata.normalize("NFC", text).strip()


def _digest(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


class TranslationCache:
    def __init__(self, path: Path | None, fingerprint: dict):
        self.path, self.fingerprint = path, fingerprint
        self.fp = _digest(fingerprint)[:16]
        self.entries: dict[str, str] = {}
        self.stale = 0          # entries on disk written under other settings (ignored)
        self.hits = self.misses = 0
        if path is not None and path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                try:  # a line cut off by a crash is ignored
                    r = json.loads(line)
                    key, fp, en = r["k"], r["fp"], r["en"]
                except (ValueError, KeyError, TypeError):
                    continue
                if fp == self.fp:
                    self.entries[key] = en
                else:
                    self.stale += 1

    def key(self, text: str, lang: str) -> str:
        return _digest({"fp": self.fp, "lang": lang, "text": text})

    def get(self, text: str, lang: str) -> str | None:
        return self.entries.get(self.key(normalise(text), lang))

    def put_many(self, items: list[tuple[str, str, str]]) -> None:
        """items: (text, lang, english). Appended and fsynced, so a crash loses nothing already translated."""
        lines = []
        for text, lang, en in items:
            k = self.key(normalise(text), lang)
            self.entries[k] = en
            lines.append(json.dumps({"k": k, "fp": self.fp, "lang": lang, "en": en,
                                     "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}, ensure_ascii=False))
        if self.path is None or not lines:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
            f.flush()
            os.fsync(f.fileno())

    def translate_many(self, real, texts: list[str], lang: str, batch: int = 4) -> list[str]:
        """English for each text (normalised form): from the cache, translating only what is missing."""
        norm = [normalise(t) for t in texts]
        missing = list(dict.fromkeys(t for t in norm if self.key(t, lang) not in self.entries))
        self.hits += sum(1 for t in norm if self.key(t, lang) in self.entries)
        self.misses += len(missing)
        if missing:
            outs = real.translate_many(missing, lang, batch=batch)
            self.put_many([(t, lang, o) for t, o in zip(missing, outs)])
        return [self.entries[self.key(t, lang)] for t in norm]

    def summary(self) -> str:
        return (f"translation cache: {len(self.entries)} usable entries, {self.hits} hits, {self.misses} translated"
                + (f", {self.stale} older entries ignored (translator model or settings changed)" if self.stale else ""))


def cache_for(real, path: Path | None = DEFAULT_PATH) -> TranslationCache | None:
    """A cache bound to this translator's fingerprint, or None if it cannot batch-translate."""
    if real is None or not hasattr(real, "translate_many"):
        return None
    return TranslationCache(path, getattr(real, "fingerprint", {"model": getattr(real, "name", "unknown")}))
