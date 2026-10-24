"""POST /api/extract: files and screenshots -> text, processed in memory only."""
import io
import os
import re
import sys
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import imagegen as g  # noqa: E402

from app import ocr  # noqa: E402
from app.extract import clean_screenshot, extract, sender_of  # noqa: E402
from app.features import domain_of, find_urls  # noqa: E402
from app.main import STATE, app  # noqa: E402

needs_ocr = pytest.mark.skipif(not ocr.available(), reason="tesseract (eng) is not installed")
needs_kannada = pytest.mark.skipif(not {"kan", "osd"} <= set(ocr.installed_langs()), reason="tesseract kan/osd packs missing")


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


def up(client, data, name="", ui="en"):
    return client.post(f"/api/extract?ui_lang={ui}", content=data, headers={"X-Filename": name})


def ok(client, data, name="", ui="en"):
    r = up(client, data, name, ui)
    assert r.status_code == 200, r.text
    return r.json()


def err(client, data, status, code, name="", ui="en"):
    r = up(client, data, name, ui)
    assert r.status_code == status and r.json()["error_code"] == code, r.text
    return r.json()


def link_domains(text):
    """Domains of the links in the text – what the URL checks work on (a path character may be misread, the domain must not)."""
    return [domain_of(u) for u in find_urls(text)]


KYC_TEXT = "URGENT: Your bank KYC expires today. Verify at http://secure-kyc-update.example/verify or your account will be blocked."


# ------------------------------------------------------------------------------------------ .txt and .eml
def test_txt_utf8_utf16_and_cp1252(client):
    assert ok(client, KYC_TEXT.encode(), "m.txt")["text"] == KYC_TEXT
    d = ok(client, "ನಿಮ್ಮ ಖಾತೆ ನಿರ್ಬಂಧಿಸಲಾಗುವುದು".encode("utf-16"), "kn.txt")
    assert d["detected_language"] == "kn" and d["source_type"] == "txt" and d["ocr_used"] is False
    assert "£900 prize" in ok(client, "£900 prize".encode("cp1252"), "old.txt")["text"]


def test_eml_subject_and_body(client):
    d = ok(client, g.eml("Verify your account", text="Click http://evil.example/login now."), "m.eml")
    assert d["source_type"] == "eml" and d["text"].startswith("Verify your account\n\nClick http://evil.example/login")


def test_eml_html_keeps_link_targets_and_drops_scripts(client):
    html = ('<html><head><style>p{}</style></head><body><script>alert(1)</script><p>Dear customer,</p>'
            '<p><a href="http://evil.example/login">Verify now</a></p></body></html>')
    d = ok(client, g.eml("Alert", html=html), "m.eml")
    assert "Verify now (http://evil.example/login)" in d["text"] and "alert(1)" not in d["text"] and "p{}" not in d["text"]


def test_eml_detected_without_extension(client):
    assert ok(client, g.eml("Hello", text="Body text here."), "message")["source_type"] == "eml"


def test_truncation_to_analysis_limit(client):
    d = ok(client, ("word " * 2000).encode(), "long.txt")
    assert len(d["text"]) <= 5000 and d["truncated"] is True and "TRUNCATED" in d["warnings"]


# ------------------------------------------------------------------------------------------ PDF
def test_text_pdf_uses_text_layer_without_ocr(client):
    d = ok(client, g.text_pdf(KYC_TEXT), "kyc.pdf")
    assert d["source_type"] == "pdf" and d["ocr_used"] is False and "secure-kyc-update.example/verify" in d["text"]
    assert d["pages"] == 1


@needs_ocr
def test_scanned_pdf_is_read_with_ocr(client):
    d = ok(client, g.image_pdf(g.sms_screenshot(g.KYC_EN, chrome=False)), "scan.pdf")
    assert d["ocr_used"] is True and d["source_type"] == "pdf" and d["ocr_confidence"] > 70
    assert "http://secure-kyc-update.example/verify" in d["text"] and "KYC" in d["text"]


@needs_ocr
def test_mixed_pdf_text_page_then_scanned_page(client):
    from pypdf import PdfReader, PdfWriter
    w = PdfWriter()
    w.append(PdfReader(io.BytesIO(g.text_pdf("First page has a real text layer with enough letters in it."))))
    w.append(PdfReader(io.BytesIO(g.image_pdf(g.sms_screenshot(g.KYC_EN, chrome=False)))))
    buf = io.BytesIO()
    w.write(buf)
    d = ok(client, buf.getvalue(), "mixed.pdf")
    assert d["pages"] == 2 and d["ocr_used"] is True
    assert d["text"].index("real text layer") < d["text"].index("KYC")


def test_encrypted_pdf_is_refused(client):
    from pypdf import PdfReader, PdfWriter
    w = PdfWriter()
    w.append(PdfReader(io.BytesIO(g.text_pdf(KYC_TEXT))))
    try:
        w.encrypt("secret", algorithm="RC4-128")
    except Exception:
        pytest.skip("this pypdf build cannot write RC4 encryption without extra packages")
    buf = io.BytesIO()
    w.write(buf)
    err(client, buf.getvalue(), 422, "PDF_ENCRYPTED", "locked.pdf")


def test_corrupt_pdf_and_corrupt_image(client):
    err(client, b"%PDF-1.4\nthis is not a pdf at all", 422, "FILE_UNREADABLE", "x.pdf")
    err(client, b"\x89PNG\r\n\x1a\n" + b"garbage" * 50, 422, "FILE_UNREADABLE", "x.png")


# ------------------------------------------------------------------------------------------ screenshots
@needs_ocr
def test_english_screenshot_text_ui_stripped_and_sender_prefilled(client):
    d = ok(client, g.png(g.sms_screenshot(g.KYC_EN, "AX-HDFCBK")), "shot.png")
    assert d["source_type"] == "image" and d["ocr_used"] is True and d["ocr_lang"] == "eng"
    assert "http://secure-kyc-update.example/verify" in d["text"] and "KYC expires today" in d["text"]
    for chrome in ("Reply", "5G", "Today 10:41", "AXHDFCBK", "AX-HDFCBK"):   # status bar, time stamp, button, header
        assert chrome not in d["text"]
    assert d["sender"] == "AX-HDFCBK" and d["sender_type"] == "dlt"
    assert "Reply" in d["removed"] and any("%" in r for r in d["removed"])
    assert d["low_confidence"] is False and d["ocr_confidence"] > 85 and d["detected_language"] == "en"


@needs_ocr
@needs_kannada
def test_kannada_screenshot_with_ui_language(client):
    d = ok(client, g.png(g.sms_screenshot(g.JIO_KN)), "kn.png", ui="kn")
    assert d["ocr_lang"] == "kan+eng" and d["detected_language"] == "kn"
    assert "ಜಿಯೊ" in d["text"] and "1991" in d["text"] and "jio.com" in link_domains(d["text"])
    assert d["sender"] == "JM-JIOINF" and "Reply" not in d["text"]


@needs_ocr
@needs_kannada
def test_kannada_screenshot_with_english_ui_finds_the_script_by_itself(client):
    d = ok(client, g.png(g.sms_screenshot(g.JIO_KN)), "kn.png", ui="en")   # UI language does not help here
    assert d["ocr_lang"] == "kan+eng" and d["detected_language"] == "kn" and "jio.com" in link_domains(d["text"])


@needs_ocr
def test_english_screenshot_is_not_read_with_an_indian_pack(client):
    assert ok(client, g.png(g.sms_screenshot(g.KYC_EN)), "en.png", ui="kn")["ocr_lang"] == "eng"


@needs_ocr
def test_dark_mode_jpeg_and_webp(client):
    dark = g.sms_screenshot(g.KYC_EN, dark=True)
    for data, name in ((g.jpeg(dark), "d.jpg"), (g.webp(dark), "d.webp")):
        d = ok(client, data, name)
        assert "secure-kyc-update.example/verify" in d["text"] and d["low_confidence"] is False


@needs_ocr
def test_small_thumbnail_is_upscaled_and_still_read(client):
    big = g.sms_screenshot(g.KYC_EN, chrome=False)
    small = big.resize((400, round(big.height * 400 / big.width)), Image.LANCZOS)
    assert "secure-kyc-update" in ok(client, g.png(small), "small.png")["text"]


@needs_ocr
@pytest.mark.parametrize("angle", [90, 180, 270])
def test_rotated_screenshot_is_turned_upright(client, angle):
    d = ok(client, g.png(g.sms_screenshot(g.KYC_EN).rotate(angle, expand=True)), f"rot{angle}.png")
    assert "ROTATION_FIXED" in d["warnings"] and "http://secure-kyc-update.example/verify" in d["text"]


@needs_ocr
@needs_kannada
def test_rotated_kannada_screenshot(client):
    d = ok(client, g.png(g.sms_screenshot(g.JIO_KN).rotate(90, expand=True)), "kn90.png", ui="kn")
    assert "ROTATION_FIXED" in d["warnings"] and "ಜಿಯೊ" in d["text"] and "jio.com" in link_domains(d["text"])


@needs_ocr
def test_blurry_photo_gets_low_confidence_warning(client):
    d = ok(client, g.png(g.sms_screenshot(g.KYC_EN).filter(ImageFilter.GaussianBlur(3))), "blur.png")
    assert d["low_confidence"] is True and "LOW_CONFIDENCE" in d["warnings"] and d["ocr_confidence"] < 70


# ------------------------------------------------------------------------------------------ errors
def test_oversize_file_is_refused_early_and_while_streaming(client):
    body = client.post("/api/extract", content=b"a" * (5 * 1024 * 1024 + 1))
    assert body.status_code == 413 and body.json()["error_code"] == "FILE_TOO_LARGE"
    assert "5 MB" in body.json()["message_en"] and body.json()["params"]["max_mb"] == "5"

    def chunks():                       # no Content-Length: the limit must stop the read while streaming
        for _ in range(6):
            yield b"a" * (1024 * 1024)
    r = client.post("/api/extract", content=chunks())
    assert r.status_code == 413 and r.json()["error_code"] == "FILE_TOO_LARGE"


def test_exactly_five_mb_is_accepted(client):
    d = ok(client, (b"x" * (5 * 1024 * 1024 - 1)) + b"\n", "big.txt")
    assert d["truncated"] is True


@pytest.mark.parametrize("data,name", [
    (b"PK\x03\x04" + b"\x00" * 60 + b"word/document.xml", "letter.docx"),        # .docx is a zip
    (b"MZ\x90\x00\x03\x00\x00\x00" * 8, "setup.exe"),
    (b"GIF89a\x01\x00\x01\x00\x00\x00\x00;", "anim.gif"),
    (b"\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic", "photo.heic"),
])
def test_wrong_file_type_is_refused_by_content_not_name(client, data, name):
    d = err(client, data, 415, "UNSUPPORTED_FILE_TYPE", name)
    assert ".txt" in d["message_en"] and d["message_ta"]


def test_an_exe_renamed_to_png_is_still_refused(client):
    err(client, b"MZ\x90\x00\x03\x00\x00\x00" * 8, 415, "UNSUPPORTED_FILE_TYPE", "totally-a-picture.png")


def test_empty_upload_and_blank_text(client):
    err(client, b"", 400, "NO_FILE")
    err(client, b"   \n \t \n", 422, "EMPTY_EXTRACTION", "blank.txt")


@needs_ocr
def test_blank_image_and_blank_pdf_page_have_no_text(client):
    white = Image.new("RGB", (900, 600), "white")
    err(client, g.png(white), 422, "EMPTY_EXTRACTION", "white.png")
    err(client, g.image_pdf(white), 422, "EMPTY_EXTRACTION", "white.pdf")


def test_decompression_bomb_image_is_refused_before_decoding(client):
    huge = Image.new("1", (7000, 7000))         # 49 megapixels, but compresses to a few KB
    data = g.png(huge)
    assert len(data) < 200_000
    d = err(client, data, 422, "IMAGE_TOO_LARGE", "bomb.png")
    assert d["params"] == {"max_mb": "5", "mp": "49", "max_mp": "40"} and "49" in d["message_en"]


@needs_ocr
def test_busy_when_both_ocr_slots_are_taken(client, monkeypatch):
    monkeypatch.setattr(ocr, "SLOT_WAIT", 0.05)
    assert ocr._SLOTS.acquire(timeout=1) and ocr._SLOTS.acquire(timeout=1)
    try:
        err(client, g.png(g.sms_screenshot(g.KYC_EN)), 503, "EXTRACT_BUSY", "a.png")
    finally:
        ocr._SLOTS.release()
        ocr._SLOTS.release()


def test_images_report_ocr_unavailable_when_tesseract_is_missing(client, monkeypatch):
    monkeypatch.setattr(ocr.shutil, "which", lambda name: None)
    monkeypatch.setattr(ocr, "_langs", None)
    err(client, g.png(g.sms_screenshot(g.KYC_EN)), 503, "OCR_UNAVAILABLE", "a.png")
    assert ok(client, KYC_TEXT.encode(), "still.txt")["text"] == KYC_TEXT          # text files keep working
    assert client.get("/api/health").json()["ocr_available"] is False


# ------------------------------------------------------------------------------------------ UI clean-up and sender
def test_sender_of_header_lines():
    assert sender_of("AX-HDFCBK") == "AX-HDFCBK"
    assert sender_of("‹ JM–JIOINF") == "JM-JIOINF"                                  # back arrow + en dash from OCR
    assert sender_of("< AXHDFCBK") == "AX-HDFCBK"                                  # hyphen lost, back arrow present
    assert sender_of("VM-SBIINB-S") == "VM-SBIINB-S"
    assert sender_of("+91 98765 43210") == "+91 98765 43210" and sender_of("98765 43210") == "98765 43210"
    for not_a_sender in ("AXHDFCBK", "Re-Charge", "Mom", "Your plan has expired", "JIO", "12345"):
        assert sender_of(not_a_sender) is None


def test_clean_screenshot_only_touches_top_and_bottom_whole_lines():
    raw = "\n".join([
        "10:42 56 87%", "< AXHDFCBK",                                    # status bar (OCR read 5G as 56), sender header
        "Your OTP is 482913. Valid till", "10:45",                       # a time finishing a sentence is content
        "Do not share it with anyone.", "If you want to stop these", "messages",
        "Reply",                                                         # a lone UI word in the MIDDLE of the message
        "STOP to 56767", "Call us", "if this was not you.", "More text line here",
        "Today 10:41", "Reply", "Forward"])                              # time stamp and buttons at the bottom
    text, removed, sender = clean_screenshot(raw)
    assert sender == "AX-HDFCBK"
    assert removed == ["10:42 56 87%", "Today 10:41", "Reply", "Forward"]
    assert "Valid till\n10:45" in text
    assert "messages\nReply\nSTOP to 56767" in text                    # middle of the message is never touched
    assert "Call us" in text and text.endswith("More text line here")    # content that merely contains UI words stays


def test_a_sender_mentioned_in_the_body_is_not_taken():
    body = "\n".join(["Line one of the message"] * 9 + ["AX-HDFCBK"])
    assert clean_screenshot(body)[2] is None


@needs_ocr
def test_sender_prefill_flows_into_analysis_and_history_text_is_masked(client):
    shot = g.sms_screenshot(["Your SBI account is blocked. Call 9876543210 now", "or visit http://sbi-kyc-help.example/verify"],
                            "VM-SBIINB")
    ex = ok(client, g.png(shot), "sbi.png")
    assert ex["sender"] == "VM-SBIINB" and "9876543210" in ex["text"]              # raw in the review box (browser only)
    r = client.post("/api/analyze", json={"text": ex["text"], "type": "auto", "sender": ex["sender"]})
    assert r.status_code == 200
    body = r.json()
    assert body["sender_type"] == "dlt" and any(a["kind"] == "sender_dlt" for a in body["score_breakdown"]["adjustments"])
    assert "9876543210" not in body["report"]["masked_text"] and "9876543210" not in body["original_text"]   # masked where stored


# ------------------------------------------------------------------------------------------ privacy and memory
@needs_ocr
@needs_kannada
def test_no_file_is_written_while_reading_images_and_pdfs(client, tmp_path, monkeypatch):
    scratch = tmp_path / "tmp"
    scratch.mkdir()
    monkeypatch.setenv("TMPDIR", str(scratch))            # inherited by the tesseract subprocess
    monkeypatch.setattr(tempfile, "tempdir", str(scratch))
    monkeypatch.chdir(tmp_path)
    ok(client, g.png(g.sms_screenshot(g.KYC_EN)), "a.png")
    ok(client, g.png(g.sms_screenshot(g.JIO_KN).rotate(90, expand=True)), "b.png", ui="kn")
    ok(client, g.image_pdf(g.sms_screenshot(g.KYC_EN, chrome=False)), "c.pdf")
    ok(client, g.text_pdf(KYC_TEXT), "d.pdf")
    ok(client, g.eml("Hi", text="Body"), "e.eml")
    assert list(scratch.rglob("*")) == [] and [p for p in tmp_path.rglob("*") if p != scratch] == []


@needs_ocr
def test_extract_never_loads_or_creates_a_translator(client, monkeypatch):
    from app import translator as tr
    before = STATE["translator"]

    def boom(*a, **k):
        raise AssertionError("reading a file must not touch the translator")
    monkeypatch.setattr(tr.TranslatorService, "__init__", boom)
    monkeypatch.setattr(tr.TranslatorService, "start", boom)
    monkeypatch.setattr(tr.IndicTrans2Translator, "__init__", boom)
    ok(client, g.png(g.sms_screenshot(g.KYC_EN)), "a.png")
    ok(client, g.image_pdf(g.sms_screenshot(g.KYC_EN, chrome=False)), "b.pdf")
    assert STATE["translator"] is before                  # the one shared instance, untouched
    src = Path(__file__).parents[1] / "app"
    for module in ("extract.py", "ocr.py"):
        assert "translator" not in (src / module).read_text(encoding="utf-8").lower()


def test_health_reports_ocr(client):
    h = client.get("/api/health").json()
    assert h["ocr_available"] is ocr.available()
    if ocr.available():
        assert {"eng", "kan", "hin", "tam", "mal", "tel"} <= set(h["ocr_langs"]) and "osd" not in h["ocr_langs"]


# ------------------------------------------------------------------------------------------ link recovery (no OCR needed)
def W(text, conf, left, width, top=380, height=30):
    return ocr.Word(text, conf, 1, 1, 3, left, top, width, height)


def test_recover_links_replaces_garbled_words_with_the_english_pass_link():
    chosen = [W("ಮಾಡಿ", 96, 20, 90), W("'0/0/॥೦.೦೦೧7/1/೦771210/.2", 12.9, 80, 393), W("ಅನ್ನು", 95, 490, 60)]
    english = [W("www.", 8.4, 76, 80, 374, 53), W("jio.com/r/Qm7TzKpL2", 8.4, 156, 317)]   # two pieces, no gap
    out = ocr.recover_links(chosen, english)
    assert [w.text for w in out] == ["ಮಾಡಿ", "www.jio.com/r/Qm7TzKpL2", "ಅನ್ನು"]


def test_recover_links_leaves_well_read_text_and_non_links_alone():
    good = [W("www.jio.com/r/abc", 91, 80, 393)]
    assert ocr.recover_links(good, [W("www.other.example/x", 95, 80, 393)]) == good          # chosen pass read it well
    already = [W("jio.com/r/abc", 30, 80, 300)]
    assert ocr.recover_links(already, [W("jio.com/r/ab0", 90, 80, 300)]) == already           # already a link: keep
    garbage = [W("॥೦೦೧7/", 10, 80, 200)]
    assert ocr.recover_links(garbage, [W("hello", 90, 80, 200)]) == garbage                   # English pass found no link
    assert ocr.recover_links(garbage, [W("jio.com/x", 90, 600, 200)]) == garbage              # a link elsewhere on the page
