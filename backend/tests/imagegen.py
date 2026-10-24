"""Builds test inputs for /api/extract: realistic phone SMS screenshots, PDFs and e-mails – no binary fixtures needed
except the OFL-licensed Lohit Kannada font (tests/fixtures/fonts), because no Indian-script font is installed.

A real phone draws each script with its own font, so Latin runs (links, numbers, KYC) use Pillow's built-in Latin font
and Kannada runs use Lohit Kannada.
"""
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

KANNADA_FONT = Path(__file__).parent / "fixtures" / "fonts" / "Lohit-Kannada.ttf"

JIO_KN = ["ನಿಮ್ಮ ಜಿಯೊ ಸಂಖ್ಯೆ XXXXXXXX00 ಯ ಯೋಜನೆ ಅವಧಿ ಮೀರಿದೆ", "ಮತ್ತು ಸೇವೆಗಳನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ. ಈಗ ರೀಚಾರ್ಜ್ ಮಾಡಿ",
          "www.jio.com/r/Qm7TzKpL2 ಅನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ.", "ಇತರ ಯೋಜನೆಗಳಿಗಾಗಿ, 1991 ಗೆ ಕರೆ ಮಾಡಿ."]
KYC_EN = ["URGENT: Your bank KYC expires today. Verify and update", "details at http://secure-kyc-update.example/verify",
          "or your account will be blocked within 24 hours.", "Call 1800 for help."]


def _runs(text):
    """Split into (is_kannada, segment) runs so each can be drawn with the right font."""
    out, cur, kn = [], "", None
    for ch in text:
        is_kn = "ಀ" <= ch <= "೿" or ch == "‌"
        if ch == " ":
            is_kn = kn if kn is not None else False
        if cur and is_kn != kn:
            out.append((kn, cur))
            cur = ""
        kn = is_kn
        cur += ch
    if cur:
        out.append((kn, cur))
    return out


def sms_screenshot(lines, sender="JM-JIOINF", width=1080, dark=False, size=34, chrome=True):
    """A phone SMS thread: status bar, back arrow + sender, message bubble, time stamp and a Reply button."""
    latin = ImageFont.load_default(size=int(size * 0.95))
    kannada = ImageFont.truetype(str(KANNADA_FONT), size)
    ui = ImageFont.load_default(size=30)
    big = ImageFont.load_default(size=40)
    bg, bubble, fg, sub = ("#101418", "#1f262d", "#e8eaed", "#9aa0a6") if dark else ("#f4f6fb", "#ffffff", "#222222", "#777777")
    top = 330 if chrome else 60
    h = top + len(lines) * (size + 22) + (260 if chrome else 60)
    im = Image.new("RGB", (width, h), bg)
    d = ImageDraw.Draw(im)
    if chrome:
        d.text((40, 20), "10:42", font=ui, fill=fg)
        d.text((width - 260, 20), "5G  87%", font=ui, fill=fg)
        d.text((40, 108), "<", font=big, fill=fg)
        d.text((120, 108), sender, font=big, fill=fg)
        d.rounded_rectangle((40, 230, width - 40, 230 + len(lines) * (size + 22) + 60), 28, fill=bubble)
    y = top - 68 if chrome else 30
    for line in lines:
        x = 80
        for is_kn, seg in _runs(line):
            f = kannada if is_kn else latin
            d.text((x, y), seg, font=f, fill=fg)
            x += d.textlength(seg, font=f)
        y += size + 22
    if chrome:
        d.text((60, h - 150), "Today 10:41", font=ui, fill=sub)
        d.rounded_rectangle((40, h - 100, width - 40, h - 30), 30, fill=bubble)
        d.text((80, h - 88), "Reply", font=ui, fill=sub)
    return im


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def jpeg(im, quality=88):
    b = io.BytesIO()
    im.convert("RGB").save(b, "JPEG", quality=quality)
    return b.getvalue()


def webp(im):
    b = io.BytesIO()
    im.save(b, "WEBP", quality=90)
    return b.getvalue()


def image_pdf(im):
    """A scanned-style PDF: one page that is just a picture (no text layer)."""
    b = io.BytesIO()
    im.convert("RGB").save(b, "PDF", resolution=150)
    return b.getvalue()


def text_pdf(*pages):
    """A PDF with a real text layer (Helvetica), written by hand so no PDF library is needed."""
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>"]
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(len(pages)))
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode())
    font_id = 3 + 2 * len(pages)
    for i, text in enumerate(pages):
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        content = f"BT /F1 12 Tf 72 720 Td ({safe}) Tj ET".encode()
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {4 + 2 * i} 0 R "
                    f"/Resources << /Font << /F1 {font_id} 0 R >> >> >>".encode())
        objs.append(b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream")
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, x)


def eml(subject, text=None, html=None, sender="bank@secure-update.example"):
    from email.message import EmailMessage
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Date"] = sender, "me@example.org", subject, "Sat, 24 Oct 2026 10:41:00 +0530"
    if text is not None and html is not None:
        m.set_content(text)
        m.add_alternative(html, subtype="html")
    elif html is not None:
        m.set_content(html, subtype="html")
    else:
        m.set_content(text or "")
    return m.as_bytes()
