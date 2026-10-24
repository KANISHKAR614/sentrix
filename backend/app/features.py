"""URL feature extraction and English/Tamil evidence rules.

Pure functions only (no FastAPI imports) so ml/train.py and the API compute
exactly the same features.
"""
from __future__ import annotations

import ipaddress
import re
import unicodedata
from urllib.parse import urlsplit

# ---------------------------------------------------------------- URL features
SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "cutt.ly", "ow.ly", "is.gd", "rb.gy", "tiny.cc"}
SUSPICIOUS_WORDS = ("login", "verify", "update", "kyc", "secure", "account", "bank", "free", "prize", "reward")
SUSPICIOUS_TLDS = {
    "tk", "ml", "ga", "cf", "gq", "xyz", "top", "club", "work", "click", "link", "zip", "review",
    "country", "kim", "men", "loan", "download", "racing", "online", "site", "icu", "buzz", "rest",
    "fit", "live", "support", "monster", "cyou", "sbs", "cfd",
}
SPECIAL_CHARS = set("@?=%&~")

URL_FEATURES = [
    "url_length", "host_length", "num_dots", "num_hyphens", "num_digits", "num_special",
    "has_ip_host", "uses_https", "is_shortener", "num_subdomains", "suspicious_words_count",
    "tld_suspicious",
]
# uses_https is computed and shown as rule evidence, but NOT fed to the model: in the Kaggle data
# the legit URLs are bare domains / 2002-era http links while 44% of phishing URLs use https,
# so a model would learn the spurious (backwards) rule "https => phishing".
MODEL_URL_FEATURES = [f for f in URL_FEATURES if f != "uses_https"]

_SCHEME_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*://")
URL_RE = re.compile(
    r"""(?:(?:https?://|www\.)[^\s<>"'()\[\]{}]+)"""
    r"""|(?:\b(?:[a-z0-9-]+\.)+(?:com|net|org|in|io|co|info|xyz|ly|gl|me|example|top|tk|online|site|link|click)\b(?:/[^\s<>"']*)?)""",
    re.IGNORECASE,
)


def _parse(url: str):
    u = url.strip()
    parsed = urlsplit(u if _SCHEME_RE.match(u) else "http://" + u)
    host = (parsed.hostname or "").lower().strip(".")
    return u, parsed, host


def is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return bool(re.fullmatch(r"(?:0x[0-9a-f]+|\d+)", host or "x"))


def domain_of(url: str) -> str:
    _, _, host = _parse(url)
    return host[4:] if host.startswith("www.") else host


def extract_url_features(url: str) -> dict[str, int]:
    raw, parsed, host = _parse(url)
    no_scheme = _SCHEME_RE.sub("", raw)  # length without scheme: bare domains and full URLs compare fairly
    lower = raw.lower()
    labels = [p for p in host.split(".") if p]
    ip_host = is_ip(host)
    sub_labels = labels[:-2] if len(labels) > 2 and not ip_host else []
    if sub_labels and sub_labels[0] == "www":
        sub_labels = sub_labels[1:]
    tld = labels[-1] if labels and not ip_host else ""
    return {
        "url_length": len(no_scheme),
        "host_length": len(host),
        "num_dots": no_scheme.count("."),
        "num_hyphens": no_scheme.count("-"),
        "num_digits": sum(c.isdigit() for c in no_scheme),
        "num_special": sum(c in SPECIAL_CHARS for c in no_scheme),
        "has_ip_host": int(ip_host),
        "uses_https": int(lower.startswith("https://")),
        "is_shortener": int(host in SHORTENERS or (host.startswith("www.") and host[4:] in SHORTENERS)),
        "num_subdomains": len(sub_labels),
        "suspicious_words_count": sum(lower.count(w) for w in SUSPICIOUS_WORDS),
        "tld_suspicious": int(tld in SUSPICIOUS_TLDS),
    }


def suspicious_words_in(url: str) -> list[str]:
    lower = url.lower()
    return [w for w in SUSPICIOUS_WORDS if w in lower]


def find_urls(text: str) -> list[str]:
    seen: list[str] = []
    for m in URL_RE.finditer(text):
        u = m.group(0).rstrip(".,;:!?*")
        if "@" in u.split("/")[0]:  # e-mail address, not a URL
            continue
        if u and u not in seen:
            seen.append(u)
    return seen


def is_whole_url(text: str) -> bool:
    t = text.strip()
    if not t or " " in t:
        return False
    found = find_urls(t)
    return len(found) == 1 and len(found[0]) >= len(t.rstrip(".,;:!?")) - 1


# ------------------------------------------------------------ script detection
TAMIL_CHAR = re.compile(r"[஀-௿]")


def tamil_ratio(text: str) -> float:
    t = URL_RE.sub(" ", text)
    letters = [c for c in t if c.isalpha() or TAMIL_CHAR.match(c)]
    if not letters:
        return 0.0
    return sum(bool(TAMIL_CHAR.match(c)) for c in letters) / len(letters)


def is_mainly_tamil(text: str) -> bool:
    return tamil_ratio(text) >= 0.5


# ------------------------------------------------------------- evidence rules
EN_RULES: dict[str, list[str]] = {
    "urgency": ["today", "immediately", "urgent", "urgently", "expires", "expire", "expiring",
                "within 24 hours", "within 24 hrs", "act now", "asap", "last chance", "final notice", "right now"],
    "credentials": ["kyc", "otp", "pin", "password", "verify", "verification", "update details",
                    "update your details", "cvv", "account number", "bank details", "login", "log in", "aadhaar", "pan card"],
    "money": ["prize", "won", "winner", "reward", "guaranteed returns", "lottery", "cashback", "jackpot",
              "claim", "cash", "free", "bonus", "investment", "double your money"],
    "threat": ["block", "blocked", "suspend", "suspended", "suspension", "deactivate", "deactivated",
               "will be closed", "legal action", "penalty", "terminated", "locked"],
    "delivery": ["parcel", "package", "delivery fee", "customs fee", "redelivery", "shipment on hold", "courier"],
    "job": ["work from home", "part-time job", "part time job", "earn daily", "registration fee"],
}

TA_RULES: dict[str, list[str]] = {
    "urgency": ["உடனே", "உடனடியாக", "இன்றே", "இன்று மட்டும்", "கடைசி வாய்ப்பு", "கடைசி தேதி", "அவசரம்",
                "அவசர", "24 மணி நேரத்திற்குள்", "விரைவில்", "காலாவதி", "கிளிக் செய்யவும்"],
    "threat": ["முடக்கப்படும்", "முடக்கப்பட்டது", "ரத்து", "அபராதம்", "தடை", "நிறுத்தப்படும்", "சட்ட நடவடிக்கை",
               "கைது", "மூடப்படும்", "இடைநீக்கம்"],
    "credentials": ["கடவுச்சொல்", "வங்கி கணக்கு", "ஓடிபி", "ஓ.டி.பி", "வங்கி விவரம்", "வங்கி விவரங்கள்", "ஆதார்", "பான் கார்டு",
                    "கேஒய்சி", "சரிபார்க்கவும்", "சரிபார்ப்பு", "கணக்கு எண்", "ரகசிய எண்", "புதுப்பிக்கவும்", "ஏடிஎம்"],
    "money": ["பரிசு", "வெற்றி", "வென்றுள்ளீர்கள்", "இலவசம்", "இலவச", "கேஷ்பேக்", "முதலீடு", "உறுதியான லாபம்",
              "லாட்டரி", "ரொக்கப் பரிசு", "போனஸ்", "பணம் வெல்லுங்கள்"],
    "delivery": ["பார்சல்", "கட்டணம் செலுத்தவும்", "டெலிவரி", "கூரியர்", "சுங்க கட்டணம்", "முகவரியை புதுப்பிக்கவும்"],
    "job": ["வீட்டிலிருந்து வேலை", "பகுதிநேர வேலை", "பகுதி நேர வேலை", "வேலை வாய்ப்பு", "தினமும் சம்பாதிக்கலாம்", "பதிவு கட்டணம்"],
}

PHONE_RE = re.compile(r"(?<![\w])(?:\+?\d[\d\s\-().]{7,16}\d)(?![\w])")
LONG_DIGITS_RE = re.compile(r"\d{6,}")
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")


def _en_pattern(term: str) -> re.Pattern:
    return re.compile(r"(?<![\w])" + re.escape(term).replace(r"\ ", r"\s+") + r"(?![\w])", re.IGNORECASE)


_EN_COMPILED = {k: [(t, _en_pattern(t)) for t in v] for k, v in EN_RULES.items()}


def find_phones(text: str) -> list[str]:
    out = []
    for m in PHONE_RE.finditer(URL_RE.sub(" ", text)):
        digits = re.sub(r"\D", "", m.group(0))
        if 10 <= len(digits) <= 13:
            out.append(m.group(0).strip())
    return out


def match_rules(text: str) -> list[dict]:
    """Return [{kind, lang, terms[]}] where terms are the words exactly as written in the input."""
    text_nfc = unicodedata.normalize("NFC", text)
    no_urls = URL_RE.sub(" ", text_nfc)
    hits: list[dict] = []
    for kind, pats in _EN_COMPILED.items():
        terms = []
        for _, pat in pats:
            m = pat.search(no_urls)
            if m and m.group(0) not in terms:
                terms.append(m.group(0))
        if terms:
            hits.append({"kind": kind, "lang": "en", "terms": terms})
    for kind, words in TA_RULES.items():
        terms = [w for w in words if unicodedata.normalize("NFC", w) in no_urls]
        # drop shorter words contained in a longer matched one (e.g. "அவசர" inside "அவசரம்")
        terms = [w for w in terms if not any(w != o and w in o for o in terms)]
        if terms:
            hits.append({"kind": kind, "lang": "ta", "terms": terms})
    urls = find_urls(text_nfc)
    if urls:
        hits.append({"kind": "link", "lang": "any", "terms": urls[:5]})
    phones = find_phones(text_nfc)
    if phones:
        hits.append({"kind": "phone", "lang": "any", "terms": [mask_digits(p) for p in phones[:3]]})
    return hits


# --------------------------------------------------------------------- privacy
def mask_digits(s: str, keep: int = 2) -> str:
    digits = [i for i, c in enumerate(s) if c.isdigit()]
    chars = list(s)
    for i in digits[:-keep] if keep else digits:
        chars[i] = "•"
    return "".join(chars)


def _mask_segment(t: str) -> str:
    def _phone(m: re.Match) -> str:
        d = re.sub(r"\D", "", m.group(0))
        return mask_digits(m.group(0)) if 10 <= len(d) <= 13 else m.group(0)

    t = PHONE_RE.sub(_phone, t)
    return LONG_DIGITS_RE.sub(lambda m: mask_digits(m.group(0)), t)


def mask_text(text: str) -> str:
    """Mask e-mails, phone numbers (keep last 2 digits) and long digit runs; URLs stay readable
    except for long digit runs inside them (account / tracking numbers)."""
    text = EMAIL_RE.sub(lambda m: m.group(0)[0] + "•••@" + m.group(0).split("@", 1)[1], text)
    out, last = [], 0
    for m in URL_RE.finditer(text):
        out.append(_mask_segment(text[last:m.start()]))
        out.append(LONG_DIGITS_RE.sub(lambda d: mask_digits(d.group(0)), m.group(0)))
        last = m.end()
    out.append(_mask_segment(text[last:]))
    return "".join(out)
