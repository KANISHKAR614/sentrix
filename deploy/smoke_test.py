"""Live check of a deployed (or local) SENTRIX backend: python deploy/smoke_test.py https://<user>-sentrix-api.hf.space [--origin https://sentrix.vercel.app] [--genuine-image page.jpg]

Needs only the Python standard library. Sends: one English message, one Tamil message, one screenshot (deploy/fixtures/kyc-sms.png),
a fake shopping offer (iPhone for 2,999 rupees) and a genuine-looking one. Exit code 1 if anything is wrong.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

KYC = "URGENT: Your SBI account will be blocked today. Update your KYC now at http://sbi-kyc-update.xyz/login or call 9876543210."
TAMIL = "அவசரம்: உங்கள் வங்கிக் கணக்கு இன்று முடக்கப்படும். KYC புதுப்பிக்க http://sbi-kyc-update.xyz/login இணைப்பை உடனே அழுத்தவும்."
FAKE_OFFER = "iPhone 15 only ₹2,999! Limited stock, UPI payment only, WhatsApp to order."
GENUINE_OFFER = "Wireless earbuds ₹400 (82% off, MRP ₹2,199). Sold by a marketplace seller. Cash on Delivery available. 7 days return."
FIXTURE = Path(__file__).with_name("fixtures") / "kyc-sms.png"
failed = []


def call(base, path, data=None, headers=None, raw=False, timeout=120):
    h = dict(headers or {})
    body = None
    if data is not None:
        body = data if raw else json.dumps(data).encode()
        h.setdefault("Content-Type", "application/octet-stream" if raw else "application/json")
    req = urllib.request.Request(base + path, data=body, headers=h)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"{}"), time.perf_counter() - t0, dict(r.headers)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}"), time.perf_counter() - t0, dict(e.headers)
        except Exception:
            return e.code, {}, time.perf_counter() - t0, {}


def check(name, ok, detail):
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")
    if not ok:
        failed.append(name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base")
    ap.add_argument("--origin", help="the website address that must be allowed by CORS (the Vercel URL)")
    ap.add_argument("--genuine-image", help="a real screenshot of a genuine product page (optional)")
    a = ap.parse_args()
    base = a.base.rstrip("/")

    print("waiting for the backend (a sleeping Space needs a minute or two to wake up)...")
    for _ in range(40):
        try:
            s, h, _, _ = call(base, "/api/health", timeout=30)
            if s == 200 and h.get("models_loaded"):
                break
        except Exception:
            pass
        time.sleep(5)
    s, h, dt, _ = call(base, "/api/health")
    check("health", s == 200 and h.get("models_loaded"), f"models_loaded={h.get('models_loaded')} ocr={h.get('ocr_available')} langs={h.get('ocr_langs')} translator={h.get('translator')}")
    if h.get("translator") == "loading":
        print("      translator still loading, waiting up to 3 minutes...")
        for _ in range(36):
            time.sleep(5)
            h = call(base, "/api/health")[1]
            if h.get("translator") != "loading":
                break
    check("translator ready", h.get("translator") == "ready", h.get("translator"))

    s, r, dt, _ = call(base, "/api/analyze", {"text": KYC})
    check("English scam message", s == 200 and r.get("verdict") == "scam", f"{r.get('verdict')} {r.get('probability')} in {dt:.1f}s")
    s, r, dt, _ = call(base, "/api/analyze", {"text": TAMIL})
    check("Tamil scam message", s == 200 and r.get("verdict") in ("scam", "suspicious"), f"{r.get('verdict')} {r.get('probability')} language={r.get('language')} translated={bool(r.get('translation'))} in {dt:.1f}s")
    s2, r2, dt2, _ = call(base, "/api/analyze", {"text": TAMIL})
    print(f"      same Tamil message again: {dt2:.2f}s (the repeat is served from the translation cache)")

    s, ex, dt, _ = call(base, "/api/extract", FIXTURE.read_bytes(), {"X-Filename": "kyc-sms.png"}, raw=True)
    check("screenshot read (OCR)", s == 200 and "KYC" in ex.get("text", ""), f"{len(ex.get('text', ''))} chars, confidence {ex.get('ocr_confidence')} in {dt:.1f}s")
    if s == 200:
        s, r, dt, _ = call(base, "/api/analyze", {"text": ex["text"]})
        check("screenshot text analysed", s == 200 and r.get("verdict") == "scam", f"{r.get('verdict')} {r.get('probability')}")

    s, r, dt, _ = call(base, "/api/shopping-check", {"text": FAKE_OFFER})
    check("fake offer (iPhone 2,999)", s == 200 and r.get("verdict") == "fake", f"{r.get('verdict')} score {r.get('score')}")
    s, r, dt, _ = call(base, "/api/shopping-check", {"text": GENUINE_OFFER})
    check("genuine offer", s == 200 and r.get("verdict") == "ok", f"{r.get('verdict')} score {r.get('score')}")
    if a.genuine_image:
        s, ex, _, _ = call(base, "/api/extract", Path(a.genuine_image).read_bytes(), {"X-Filename": Path(a.genuine_image).name}, raw=True)
        s, r, _, _ = call(base, "/api/shopping-check", {"text": ex.get("text", "")}) if s == 200 else (s, {}, 0, {})
        check("genuine page screenshot", s == 200 and r.get("verdict") == "ok", f"{r.get('verdict')} score {r.get('score')}")

    if a.origin:
        req = urllib.request.Request(base + "/api/health", headers={"Origin": a.origin})
        with urllib.request.urlopen(req) as resp:
            allowed = resp.headers.get("access-control-allow-origin")
        check("CORS allows the website", allowed == a.origin, f"access-control-allow-origin={allowed}")
        req = urllib.request.Request(base + "/api/health", headers={"Origin": "https://evil.example"})
        with urllib.request.urlopen(req) as resp:
            other = resp.headers.get("access-control-allow-origin")
        check("CORS refuses other websites", other is None, f"access-control-allow-origin={other}")

    print("\nALL PASSED" if not failed else f"\nFAILED: {', '.join(failed)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
