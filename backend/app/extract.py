"""Turn an uploaded file into message text: .txt, .eml, .pdf (text layer, OCR for scanned pages) and screenshots.

Everything happens in memory on the bytes handed in; nothing is written to disk. The returned text is RAW (the user
reviews and corrects it in the browser); masking happens where results are stored or exported, as for pasted text.
"""
from __future__ import annotations

import email
import email.policy
import io
import logging
import math
import re
from html.parser import HTMLParser

import pypdf
import pypdfium2 as pdfium

from . import ocr
from .brands import classify_sender
from .schemas import MAX_CHARS
from .script_detect import detect_language

MAX_UPLOAD = 5 * 1024 * 1024
MAX_TEXT_PAGES = 30           # PDF pages read for a text layer
MAX_OCR_PAGES = 5             # PDF pages sent to OCR
MIN_PAGE_LETTERS = 20         # a PDF page with fewer letters than this has no usable text layer
PDF_DPI = 200
PDF_MAX_PIXELS = 12_000_000   # rendered page size cap
SENDER_LINES = 8              # a sender/header line is looked for in the first lines of a screenshot
HEADER_LINES = 4              # UI chrome (status bar, time stamps, buttons) is removed only in these top lines ...
FOOTER_LINES = 5              # ... and these bottom lines; the middle of the message is never touched

logging.getLogger("pypdf").setLevel(logging.ERROR)


class ExtractError(Exception):
    def __init__(self, status: int, code: str, **fmt):
        super().__init__(code)
        self.status, self.code, self.fmt = status, code, fmt


# ------------------------------------------------------------------------------------------ file type
_EML_HEAD = re.compile(rb"^(?:From |Return-Path:|Received:|MIME-Version:|Delivered-To:|Message-ID:|Date:|From:|To:|Subject:)", re.I)


def sniff(data: bytes, filename: str) -> str:
    """'pdf' | 'image' | 'eml' | 'txt' decided by CONTENT; the extension is only a hint. Anything else is rejected."""
    if data[:1024].find(b"%PDF-") != -1:
        return "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n") or data.startswith(b"\xff\xd8\xff") or (
            data[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        return "image"
    head = data[:4096]
    utf16 = head.startswith((b"\xff\xfe", b"\xfe\xff"))
    if b"\x00" in head and not utf16:
        raise ExtractError(415, "UNSUPPORTED_FILE_TYPE")   # zip/docx/exe/gif/heic/other binary
    if not head.strip():
        raise ExtractError(422, "EMPTY_EXTRACTION")
    sample = head.decode("utf-16" if utf16 else "utf-8", "ignore")
    control = sum(1 for c in sample if ord(c) < 32 and c not in "\r\n\t\f")
    if control > max(3, len(sample) * 0.02):
        raise ExtractError(415, "UNSUPPORTED_FILE_TYPE")
    if filename.lower().endswith(".eml") or (_EML_HEAD.match(head.lstrip()) and (b"\n\n" in head or b"\r\n\r\n" in head)):
        return "eml"
    return "txt"


# ------------------------------------------------------------------------------------------ text and e-mail
def decode_text(data: bytes) -> str:
    for bom, enc in ((b"\xef\xbb\xbf", "utf-8-sig"), (b"\xff\xfe", "utf-16"), (b"\xfe\xff", "utf-16")):
        if data.startswith(bom):
            return data.decode(enc, "replace")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1252", "replace")


class _HtmlText(HTMLParser):
    """HTML -> text. Link targets are kept ("Verify now (http://evil.example)") because the visible text of a phishing
    link often differs from where it goes."""
    BLOCK = {"p", "div", "br", "tr", "li", "ul", "ol", "table", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"}
    SKIP = {"script", "style", "head"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0
        self.href: str | None = None
        self.anchor: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag == "a":
            self.href, self.anchor = dict(attrs).get("href"), []
        if tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skip:
            self.skip -= 1
        elif tag == "a" and self.href:
            shown = "".join(self.anchor)
            if self.href.lower().startswith(("http://", "https://")) and self.href not in shown:
                self.parts.append(f" ({self.href})")
            self.href = None
        if tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)
            if self.href is not None:
                self.anchor.append(data)


def html_to_text(html: str) -> str:
    p = _HtmlText()
    try:
        p.feed(html)
        p.close()
    except Exception:
        pass
    return "".join(p.parts)


def read_eml(data: bytes) -> str:
    try:
        msg = email.message_from_bytes(data, policy=email.policy.default)
        subject = str(msg["subject"] or "").strip()
        part = msg.get_body(preferencelist=("plain", "html"))
        body = ""
        if part is not None:
            try:
                body = part.get_content()
            except Exception:  # unknown charset etc.
                payload = part.get_payload(decode=True) or b""
                body = payload.decode("utf-8", "replace")
            if part.get_content_type() == "text/html":
                body = html_to_text(body)
    except Exception as e:
        raise ExtractError(422, "FILE_UNREADABLE") from e
    return (subject + "\n\n" + body).strip()


# ------------------------------------------------------------------------------------------ PDF
def _has_text_layer(text: str) -> bool:
    letters = sum(1 for c in text if c.isalpha())
    junk = sum(1 for c in text if c == "�" or 0xE000 <= ord(c) <= 0xF8FF) + 5 * text.count("(cid:")
    return letters >= MIN_PAGE_LETTERS and junk <= 0.1 * max(len(text), 1)


def read_pdf(data: bytes, ui_lang: str) -> tuple[str, dict]:
    """Text layer where there is one; pages without it are rendered and read with OCR."""
    try:
        reader = pypdf.PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted and not reader.decrypt(""):
            raise ExtractError(422, "PDF_ENCRYPTED")
        n_pages = len(reader.pages)
        texts: list[str | None] = []
        for page in reader.pages[:MAX_TEXT_PAGES]:
            t = (page.extract_text() or "").strip()
            texts.append(t if _has_text_layer(t) else None)
    except ExtractError:
        raise
    except Exception as e:
        raise ExtractError(422, "FILE_UNREADABLE") from e

    info: dict = {"pages": n_pages, "warnings": []}
    if n_pages > MAX_TEXT_PAGES:
        info["warnings"].append("PDF_PAGE_LIMIT")
    need_ocr = [i for i, t in enumerate(texts) if t is None][:MAX_OCR_PAGES]
    if len([t for t in texts if t is None]) > MAX_OCR_PAGES and "PDF_PAGE_LIMIT" not in info["warnings"]:
        info["warnings"].append("PDF_PAGE_LIMIT")
    confs: list[float] = []
    ocr_lang = None
    if need_ocr and not ocr.available():
        if not any(texts):
            raise ExtractError(503, "OCR_UNAVAILABLE")
        info["warnings"].append("OCR_UNAVAILABLE")
        need_ocr = []
    if need_ocr:
        try:
            doc = pdfium.PdfDocument(data)
            with ocr.slot():
                chars = sum(len(t) for t in texts if t)
                for i in need_ocr:
                    if chars >= MAX_CHARS:
                        break
                    page = doc[i]
                    w, h = page.get_size()
                    scale = min(PDF_DPI / 72, math.sqrt(PDF_MAX_PIXELS / max(w * h, 1)))
                    res = ocr.ocr_image(page.render(scale=scale).to_pil(), ui_lang)
                    texts[i] = res.text
                    chars += len(res.text)
                    ocr_lang = ocr_lang or res.lang
                    if res.confidence is not None:
                        confs.append(res.confidence)
                    info["warnings"] += [w_ for w_ in res.warnings if w_ not in info["warnings"]]
        except ocr.OcrError:
            raise
        except ExtractError:
            raise
        except Exception as e:
            raise ExtractError(422, "FILE_UNREADABLE") from e
        info.update(ocr_used=True, ocr_pages=len(confs), ocr_lang=ocr_lang,
                    ocr_confidence=round(sum(confs) / len(confs), 1) if confs else None)
    return "\n\n".join(t for t in texts if t), info


# ------------------------------------------------------------------------------------------ screenshot clean-up
_TIME = r"(?:[01]?\d|2[0-3])[:.][0-5]\d(?:\s?[AaPp]\.?[Mm]\.?)?"
_PCT = r"\d{1,3}\s?%"
_STATUS_TOKEN = re.compile(rf"(?:{_TIME}|[AaPp]\.?[Mm]\.?|[2345]G\+?|LTE\+?|VoLTE|Wi-?Fi|H\+?|R|E|{_PCT}|[\W_]+)", re.I)
_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
_DAY = r"(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?"
_STAMP = re.compile(
    rf"(?:today|yesterday|now|just now|{_DAY}|(?:{_DAY}\s+)?(?:\d{{1,2}}\s+{_MONTH}|{_MONTH}\s+\d{{1,2}})(?:,?\s+\d{{4}})?)"
    rf"(?:[\s,·•-]+{_TIME})?", re.I)
_BUTTONS = {
    "reply", "reply all", "forward", "delete", "block", "block number", "report spam", "report as spam", "report junk",
    "call", "save", "send", "copy", "share", "add to contacts", "add contact", "text message", "sms/mms", "sms",
    "rcs message", "type a message", "chat features", "delivered", "not delivered", "tap to load", "tap to download",
    "open", "details", "more", "message", "messages", "unsubscribe", "mark as read",
}
_DLT = re.compile(r"[A-Z]{2}-[A-Z0-9]{6}(?:-[SPTG])?")
_PHONE_HEADER = re.compile(r"(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}")


def _is_status_line(line: str) -> bool:
    """'10:42 5G 87%' – also when OCR garbles a token ('5G' read as '56'): a short line with a time AND a percentage."""
    toks = line.split()
    if not toks:
        return False
    has_time = any(re.fullmatch(_TIME, t, re.I) for t in toks)
    has_pct = any(re.fullmatch(_PCT, t) for t in toks)
    if has_time and has_pct and len(toks) <= 8 and len(line) <= 30:
        return True
    return all(_STATUS_TOKEN.fullmatch(t) for t in toks) and (has_time or has_pct)


def _is_chrome(line: str) -> bool:
    plain = re.sub(r"[^\w\s/:.,+-]", "", line).strip()
    if not plain:
        return True                                  # stray icon glyphs
    return bool(_is_status_line(line) or _STAMP.fullmatch(plain) or re.sub(r"[^\w\s/]", "", line).strip().lower() in _BUTTONS)


_ARROWS = "<‹←❮«〈"
_CONTINUES = re.compile(r"(?:\b(?:at|by|till|until|before|after|from|on|between|to)|[@,:-])\s*$", re.I)


def sender_of(line: str) -> str | None:
    """The sender if this line is a header line: a DLT header (AX-HDFCBK, JM-JIOINF-S) or a bare phone number.
    OCR often drops the hyphen, so 'AXHDFCBK' is accepted when the line starts with a back arrow."""
    norm = re.sub(r"[‐‑‒–—−]", "-", line).strip()
    cand = re.sub(r"[^\w)]+$", "", re.sub(r"^[^\w+]+", "", norm)).strip()
    if _DLT.fullmatch(cand) or _PHONE_HEADER.fullmatch(cand):
        return cand
    if norm[:1] in _ARROWS:
        m = re.fullmatch(r"([A-Z]{2})([A-Z0-9]{6})(-[SPTG])?", cand)
        if m:
            return f"{m[1]}-{m[2]}{m[3] or ''}"
    return None


def clean_screenshot(text: str) -> tuple[str, list[str], str | None]:
    """Remove obvious phone UI (status bar, time stamps, buttons) from the top and bottom of OCR text, and read the
    sender line. Only WHOLE lines that are pure UI are removed, and only near the top or bottom."""
    lines = [ln.strip() for ln in text.splitlines()]
    non_empty = [i for i, ln in enumerate(lines) if ln]
    zone = {i for k, i in enumerate(non_empty) if k < HEADER_LINES or k >= len(non_empty) - FOOTER_LINES}
    sender, drop = None, set()
    for i in non_empty[:SENDER_LINES]:
        sender = sender_of(lines[i])
        if sender:
            drop.add(i)
            break
    removed = []
    prev = ""
    for i in non_empty:
        # a time that finishes a sentence ("Valid till" / "10:45") is message content, not a time stamp
        if i in zone and i not in drop and _is_chrome(lines[i]) and not _CONTINUES.search(prev):
            drop.add(i)
            removed.append(lines[i])
        elif i not in drop:
            prev = lines[i]
    kept = [ln for i, ln in enumerate(lines) if i not in drop]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip(), removed, sender


# ------------------------------------------------------------------------------------------ main entry
def _ocr_error(e: ocr.OcrError) -> ExtractError:
    if isinstance(e, ocr.OcrUnavailable):
        return ExtractError(503, "OCR_UNAVAILABLE")
    if isinstance(e, ocr.OcrBusy):
        return ExtractError(503, "EXTRACT_BUSY")
    if isinstance(e, ocr.OcrTimeout):
        return ExtractError(504, "OCR_TIMEOUT")
    if isinstance(e, ocr.ImageTooLarge):
        return ExtractError(422, "IMAGE_TOO_LARGE", mp=round(e.megapixels), max_mp=round(ocr.MAX_PIXELS / 1e6))
    return ExtractError(422, "FILE_UNREADABLE")


def extract(data: bytes, filename: str | None = "", ui_lang: str = "en") -> dict:
    """Bytes in, ExtractResponse-shaped dict out. Raises ExtractError / ocr errors (mapped to API errors by main)."""
    kind = sniff(data, filename or "")
    out: dict = {"source_type": "image" if kind == "image" else kind, "ocr_used": False, "ocr_confidence": None,
                 "ocr_lang": None, "sender": None, "sender_type": None, "removed": [], "pages": None,
                 "warnings": []}
    try:
        if kind == "txt":
            text = decode_text(data)
        elif kind == "eml":
            text = read_eml(data)
        elif kind == "pdf":
            text, info = read_pdf(data, ui_lang)
            out.update(info)
            conf = out.get("ocr_confidence")
            if out.get("ocr_used") and (conf is None or conf < ocr.LOW_CONFIDENCE):
                out["warnings"].append("LOW_CONFIDENCE")
        else:
            res = ocr.read_image_bytes(data, ui_lang)
            text, removed, sender = clean_screenshot(res.text)
            out.update(ocr_used=True, ocr_confidence=res.confidence, ocr_lang=res.lang, removed=removed,
                       sender=sender, sender_type=classify_sender(sender))
            out["warnings"] += res.warnings
            if res.rotated:
                out["warnings"].append("ROTATION_FIXED")
            if res.confidence is None or res.confidence < ocr.LOW_CONFIDENCE or res.words < 3:
                out["warnings"].append("LOW_CONFIDENCE")
    except ocr.OcrError as e:
        raise _ocr_error(e) from e

    text = re.sub(r"[ \t]+\n", "\n", text.replace("\r\n", "\n").replace("\r", "\n")).strip()
    if not re.search(r"\w", text):
        raise ExtractError(422, "EMPTY_EXTRACTION")
    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS].rstrip()
        out["warnings"].append("TRUNCATED")
    out["text"] = text
    out["truncated"] = "TRUNCATED" in out["warnings"]
    out["low_confidence"] = "LOW_CONFIDENCE" in out["warnings"]
    out["detected_language"] = detect_language(text)
    out["warnings"] = list(dict.fromkeys(out["warnings"]))
    return out
