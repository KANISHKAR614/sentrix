"""OCR with Tesseract, entirely in memory.

The image is piped to the `tesseract` binary on stdin and the result read from stdout, so an upload never touches
the disk (pytesseract would write every image to a temp file). Steps for one image:
  decode (pixel cap) -> flatten alpha -> grayscale -> invert dark mode -> auto-contrast -> up/down-scale
  -> orientation + script detection (OSD) and rotation fix -> read with a few candidate language packs
  -> keep the pack with the best character-weighted confidence (English unless another clearly wins).
"""
from __future__ import annotations

import io
import os
import re
import shutil
import subprocess
import threading
import warnings
from contextlib import contextmanager
from dataclasses import dataclass, field

from PIL import Image, ImageOps, ImageStat

from .features import URL_RE

MAX_PIXELS = 40_000_000       # decoded pixels; protects against decompression bombs
MAX_SIDE = 2400               # larger images are shrunk (phone photos of a screen, scans)
UPSCALE_BELOW = 1000          # images narrower than this are enlarged: small text is misread (59 -> 83 confidence)
UPSCALE_TO = 1400
DARK_BELOW = 110              # mean grey level under which the image is treated as dark mode and inverted
MIN_ORIENTATION_CONF = 2.0    # OSD orientation confidence needed before rotating (correct detections score 5-11)
LANG_MARGIN = 3.0             # a non-English pack must beat English by this many confidence points
LOW_CONFIDENCE = 70.0         # below this the UI warns that text may be misread
CALL_TIMEOUT = 30             # seconds per tesseract call
MAX_PARALLEL = 2              # OCR jobs at the same time (each tesseract runs single-threaded)
SECOND_PASS_CONF = 70.0       # inverted-pass words kept only when read at least this confidently
WEAK_WORD = 50.0              # first-pass words below this may be replaced by a confident inverted-pass word
SLOT_WAIT = 8.0               # seconds a request waits for a free slot before "busy"

PACK = {"en": "eng", "ta": "tam", "kn": "kan", "hi": "hin", "ml": "mal", "te": "tel"}
OSD_SCRIPT = {"Kannada": "kn", "Devanagari": "hi", "Tamil": "ta", "Malayalam": "ml", "Telugu": "te"}


class OcrError(Exception):
    pass


class OcrUnavailable(OcrError):
    """tesseract (or its English pack) is not installed."""


class OcrBusy(OcrError):
    pass


class OcrTimeout(OcrError):
    pass


class OcrFailed(OcrError):
    pass


class BadImage(OcrError):
    pass


class ImageTooLarge(OcrError):
    def __init__(self, megapixels: float):
        super().__init__(f"{megapixels:.0f} megapixels")
        self.megapixels = megapixels


@dataclass
class OcrResult:
    text: str
    confidence: float | None
    lang: str
    rotated: int = 0
    words: int = 0
    warnings: list[str] = field(default_factory=list)


_langs: frozenset[str] | None = None
_SLOTS = threading.BoundedSemaphore(MAX_PARALLEL)


def installed_langs() -> frozenset[str]:
    """Language packs known to tesseract (cached once found)."""
    global _langs
    if _langs:
        return _langs
    exe = shutil.which("tesseract")
    if not exe:
        return frozenset()
    try:
        out = subprocess.run([exe, "--list-langs"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return frozenset()
    _langs = frozenset(line.strip() for line in out.splitlines()[1:] if line.strip())
    return _langs


def available() -> bool:
    return "eng" in installed_langs()


@contextmanager
def slot(wait: float = SLOT_WAIT):
    """Hold one of the OCR slots; a request that cannot get one in time gets OcrBusy instead of piling up."""
    if not _SLOTS.acquire(timeout=wait):
        raise OcrBusy("all OCR slots are busy")
    try:
        yield
    finally:
        _SLOTS.release()


def _run(args: list[str], data: bytes) -> str:
    exe = shutil.which("tesseract")
    if not exe:
        raise OcrUnavailable("tesseract is not installed")
    try:
        p = subprocess.run([exe, "stdin", "stdout", *args], input=data, capture_output=True, timeout=CALL_TIMEOUT,
                           env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    except subprocess.TimeoutExpired as e:
        raise OcrTimeout("tesseract timed out") from e
    except OSError as e:
        raise OcrUnavailable(str(e)) from e
    if p.returncode != 0:
        raise OcrFailed(p.stderr.decode("utf-8", "replace")[-200:])
    return p.stdout.decode("utf-8", "replace")


# ------------------------------------------------------------------------------------------ image preparation
def load_image(data: bytes) -> Image.Image:
    """Decode an image from bytes. Rejects images over MAX_PIXELS before decoding the pixels."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            im = Image.open(io.BytesIO(data))
            w, h = im.size
            if w * h > MAX_PIXELS:
                raise ImageTooLarge(w * h / 1e6)
            im = ImageOps.exif_transpose(im)  # phone photos carry their rotation in EXIF
            im.load()
    except ImageTooLarge:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as e:
        raise ImageTooLarge(MAX_PIXELS / 1e6 * 2) from e
    except Exception as e:  # corrupt / truncated / unsupported image data
        raise BadImage(str(e)) from e
    return im


def preprocess(im: Image.Image) -> Image.Image:
    """Grayscale, invert dark mode, auto-contrast, and bring the size into a range Tesseract reads well."""
    if im.mode in ("RGBA", "LA", "P"):
        rgba = im.convert("RGBA")
        flat = Image.new("RGBA", rgba.size, "white")
        flat.alpha_composite(rgba)
        im = flat
    g = ImageOps.grayscale(im)
    if ImageStat.Stat(g).mean[0] < DARK_BELOW:
        g = ImageOps.invert(g)
    g = ImageOps.autocontrast(g, cutoff=1)
    w, h = g.size
    if max(w, h) > MAX_SIDE:
        f = MAX_SIDE / max(w, h)
        g = g.resize((round(w * f), round(h * f)), Image.LANCZOS)
    elif w < UPSCALE_BELOW:
        f = min(4.0, UPSCALE_TO / w)
        g = g.resize((round(w * f), round(h * f)), Image.LANCZOS)
    return g


def to_png(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, "PNG", compress_level=1)
    return buf.getvalue()


# ------------------------------------------------------------------------------------------ tesseract output
@dataclass
class Word:
    text: str
    conf: float
    block: int
    par: int
    line: int
    left: int = 0
    top: int = 0
    width: int = 0
    height: int = 0


def parse_tsv(tsv: str) -> list[Word]:
    words = []
    for row in tsv.splitlines()[1:]:
        p = row.split("\t", 11)
        if len(p) < 12 or p[0] != "5" or not p[11].strip():
            continue
        try:
            words.append(Word(p[11].strip(), float(p[10]), int(p[2]), int(p[3]), int(p[4]),
                              int(p[6]), int(p[7]), int(p[8]), int(p[9])))
        except ValueError:
            continue
    return words


def render_text(words: list[Word]) -> str:
    """Lines in reading order; a blank line between paragraphs/blocks."""
    lines: list[tuple[tuple[int, int, int], list[str]]] = []
    for w in words:
        k = (w.block, w.par, w.line)
        if lines and lines[-1][0] == k:
            lines[-1][1].append(w.text)
        else:
            lines.append((k, [w.text]))
    out: list[str] = []
    for i, (k, ws) in enumerate(lines):
        if i and k[:2] != lines[i - 1][0][:2]:
            out.append("")
        out.append(" ".join(ws))
    return "\n".join(out).strip()


def _share_inside(w: Word, box: Word) -> float:
    """Fraction of w's area that lies inside box."""
    ix = max(0, min(w.left + w.width, box.left + box.width) - max(w.left, box.left))
    iy = max(0, min(w.top + w.height, box.top + box.height) - max(w.top, box.top))
    return ix * iy / max(w.width * w.height, 1)


def recover_links(words: list[Word], english: list[Word]) -> list[Word]:
    """A Latin link inside Indic text is often read as Indic-looking garbage by an Indic+English pass, while the
    English-only pass reads the same spot correctly (though with a low confidence, because the neighbouring Indic text
    confuses it). Only words the chosen pass itself read badly (confidence < 60, not already a link) are touched: if the
    English words in the same place form a link, that link replaces them. Links are what the URL checks need most."""
    out: list[Word] = []
    for w in words:
        if w.conf >= 60 or URL_RE.search(w.text):
            out.append(w)
            continue
        parts = sorted((e for e in english if _share_inside(e, w) >= 0.4), key=lambda e: e.left)
        joined, prev = "", None
        for e in parts:
            joined += ("" if prev is None or e.left - (prev.left + prev.width) < 14 else " ") + e.text
            prev = e
        m = URL_RE.search(joined)
        if m:
            out.append(Word(m.group(0), w.conf, w.block, w.par, w.line, w.left, w.top, w.width, w.height))
        else:
            out.append(w)
    return out


def high_contrast_inverse(im: Image.Image) -> Image.Image:
    """Inverted, auto-contrasted copy: white text on coloured buttons ("Add to Bag", sale banners) becomes dark
    text on a light background, which Tesseract reads far better than the normal pass does."""
    return ImageOps.autocontrast(ImageOps.invert(im), cutoff=2)


def merge_second_pass(words: list[Word], extra: list[Word]) -> list[Word]:
    """Add confidently read words of the inverted pass where the first pass read nothing. A word on the same visual
    line as first-pass words joins that line (in left-to-right order); others form new lines in top-to-bottom place.
    Solid first-pass words are never changed, so clear message screenshots read as before."""
    def solid(w: Word) -> bool:  # a real first-pass word: read confidently and at least two letters or digits
        return w.conf >= WEAK_WORD and sum(c.isalnum() for c in w.text) >= 2

    def overlaps(a: Word, b: Word) -> bool:
        return _share_inside(a, b) > 0.2 or _share_inside(b, a) > 0.2

    add = [e for e in extra if e.conf >= SECOND_PASS_CONF and len(e.text) > 1
           and not any(overlaps(e, w) for w in words if solid(w))]
    if not add:
        return words
    # weak first-pass words (photo texture or a column of stray marks read as letters) give way to a confident word
    words = [w for w in words if solid(w) or not any(overlaps(w, e) for e in add)]
    lines: list[list[Word]] = []
    for w in words:
        if lines and (lines[-1][0].block, lines[-1][0].par, lines[-1][0].line) == (w.block, w.par, w.line):
            lines[-1].append(w)
        else:
            lines.append([w])
    new_key = 100_000
    for e in sorted(add, key=lambda e: (e.top, e.left)):
        mid = e.top + e.height / 2
        line = next((ln for ln in lines if min(w.top for w in ln) <= mid <= max(w.top + w.height for w in ln)), None)
        if line is not None:
            k = line[0]
            line.append(Word(e.text, e.conf, k.block, k.par, k.line, e.left, e.top, e.width, e.height))
            line.sort(key=lambda w: w.left)
            continue
        new_key += 1
        pos = sum(1 for ln in lines if min(w.top for w in ln) < e.top)
        lines.insert(pos, [Word(e.text, e.conf, new_key, 0, 0, e.left, e.top, e.width, e.height)])
    return [w for ln in lines for w in ln]


def confidence(words: list[Word]) -> float | None:
    """Mean word confidence weighted by word length (long garbled words count more than stray marks)."""
    total = sum(len(w.text) for w in words)
    if not total:
        return None
    return round(sum(max(w.conf, 0.0) * len(w.text) for w in words) / total, 1)


def detect_orientation(png: bytes) -> tuple[int, float, str | None] | None:
    """(degrees to rotate clockwise, orientation confidence, script name) from Tesseract OSD, or None."""
    try:
        out = _run(["-l", "osd", "--psm", "0"], png)
    except OcrFailed:  # "Too few characters" etc.
        return None
    rot = re.search(r"Rotate:\s*(\d+)", out)
    conf = re.search(r"Orientation confidence:\s*([\d.]+)", out)
    script = re.search(r"Script:\s*(\w+)", out)
    if not rot or not conf:
        return None
    return int(rot.group(1)), float(conf.group(1)), script.group(1) if script else None


def candidate_packs(ui_lang: str, script_lang: str | None, found: frozenset[str]) -> tuple[list[str], list[str]]:
    """English first, then UI language + English, then the detected script + English (missing packs are reported)."""
    cands, warns = ["eng"], []
    for code in (ui_lang, script_lang):
        pack = PACK.get(code or "")
        if not pack or pack == "eng":
            continue
        if pack not in found:
            warns.append("OCR_LANG_PACK_MISSING")
        elif f"{pack}+eng" not in cands:
            cands.append(f"{pack}+eng")
    return cands, warns


def ocr_image(im: Image.Image, ui_lang: str = "en") -> OcrResult:
    """Read a decoded image. The caller must hold a slot()."""
    found = installed_langs()
    if "eng" not in found:
        raise OcrUnavailable("tesseract English pack is missing")
    pre = preprocess(im)
    png = to_png(pre)
    rotated, script_lang = 0, None
    osd = detect_orientation(png)
    if osd:
        rot, oconf, script = osd
        script_lang = OSD_SCRIPT.get(script or "")
        if rot in (90, 180, 270) and oconf >= MIN_ORIENTATION_CONF:
            pre = pre.rotate(-rot, expand=True, fillcolor=255)  # OSD says how far to turn it clockwise
            png, rotated = to_png(pre), rot
    cands, warns = candidate_packs(ui_lang, script_lang, found)
    runs = []
    for lang in cands:
        words = parse_tsv(_run(["-l", lang, "tsv"], png))
        runs.append((lang, words, confidence(words)))
    base = runs[0]
    best = base
    for r in runs[1:]:
        if r[2] is not None and (best[2] is None or r[2] > best[2] + (LANG_MARGIN if best is base else 0)):
            best = r
    lang, words, conf = best
    if best is not base and base[1]:
        words = recover_links(words, base[1])   # the reported confidence stays that of the pass that was read
    # second pass (English, sparse text) on an inverted high-contrast copy for text on coloured buttons and banners
    extra = parse_tsv(_run(["-l", "eng", "--psm", "11", "tsv"], to_png(high_contrast_inverse(pre))))
    words = merge_second_pass(words, extra)
    return OcrResult(render_text(words), conf, lang, rotated, len(words), warns)


def read_image_bytes(data: bytes, ui_lang: str = "en") -> OcrResult:
    with slot():
        return ocr_image(load_image(data), ui_lang)
