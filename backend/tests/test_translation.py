"""Script detection and the translate-then-analyse API path (with a fake translator – no model download)."""
import pytest
from fastapi.testclient import TestClient

from app.main import STATE, app
from app.script_detect import detect_language
from app.translator import TranslationError, TranslatorService

HINDI_SCAM = "आपका बैंक खाता आज बंद हो जाएगा। तुरंत KYC अपडेट करें: http://secure-kyc-update.example/verify"
HINDI_EN = ("Your bank account will be blocked today. Update KYC immediately: "
            "http://secure-kyc-update.example/verify")
TAMIL_SCAM = "உங்கள் வங்கி கணக்கு முடக்கப்படும். உடனே இணைப்பை கிளிக் செய்யவும்: http://secure-kyc-update.example"


class FakeTranslator:
    name = "fake-translator"

    def __init__(self, table: dict[str, str]):
        self.table, self.calls = table, []

    def translate(self, text: str, lang: str) -> str:
        self.calls.append((text, lang))
        if text not in self.table:
            raise TranslationError("not in table")
        return self.table[text]


@pytest.fixture(scope="module")
def client():
    app.state.limiter.enabled = False
    with TestClient(app) as c:
        yield c
    app.state.limiter.enabled = True


@pytest.fixture
def translator():
    """Swap in a ready fake translator for one test, then restore the real (disabled) one."""
    old = STATE["translator"]
    svc = TranslatorService("none")
    fake = FakeTranslator({HINDI_SCAM: HINDI_EN, TAMIL_SCAM: "Your bank account will be blocked. Click the link "
                           "immediately: http://secure-kyc-update.example"})
    svc.use(fake)
    STATE["translator"] = svc
    yield fake
    STATE["translator"] = old


def post(client, text, type_="auto"):
    return client.post("/api/analyze", json={"text": text, "type": type_})


# ------------------------------------------------------------------ script detection
@pytest.mark.parametrize("text,lang", [
    ("உங்கள் கணக்கு முடக்கப்படும்", "ta"),
    ("ನಿಮ್ಮ ಖಾತೆಯನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗುವುದು", "kn"),
    ("आपका खाता बंद हो जाएगा", "hi"),
    ("നിങ്ങളുടെ അക്കൗണ്ട് ബ്ലോക്ക് ചെയ്യും", "ml"),
    ("మీ ఖాతా బ్లాక్ చేయబడుతుంది", "te"),
    ("Your account will be blocked today", "en"),
    ("Ungal account block aagum, udane KYC update pannunga", "en"),  # romanised Tamil = English
    ("aapka khata band ho jayega", "en"),                              # romanised Hindi = English
    ("", "en"),
    ("12345 !!! http://example.com", "en"),
])
def test_detect_language(text, lang):
    assert detect_language(text) == lang


def test_detect_ignores_urls_and_needs_a_real_share():
    # a single Hindi word inside a long English message stays English
    assert detect_language("Please verify your account today or it will be closed. धन्यवाद") == "en"
    # URL letters do not dilute the Indic share
    assert detect_language("ఖాతా బ్లాక్ http://very-long-domain-name-with-many-letters.example/path/to/page") == "te"


# ------------------------------------------------------------------ API: translate-then-analyse
def test_hindi_is_translated_then_scored(client, translator):
    r = post(client, HINDI_SCAM)
    assert r.status_code == 200, r.text
    body = r.json()
    assert translator.calls == [(HINDI_SCAM, "hi")]
    assert body["detected_language"] == "hi" and body["language"] == "hindi"
    assert body["translated"] is True and body["translator"] == "fake-translator"
    assert body["translation"] == HINDI_EN
    assert body["original_text"] == HINDI_SCAM
    assert body["tamil_limited"] is False
    # the English model scored the translation: English rule evidence comes from it
    kinds = {e["kind"] for e in body["evidence"]}
    assert {"urgency", "threat", "credentials"} <= kinds
    assert body["verdict"] == "scam"
    # URLs are extracted from the ORIGINAL text and still go through the URL model
    assert [u["domain"] for u in body["urls"]] == ["secure-kyc-update.example"]
    for key in ("probability", "evidence", "graph", "message"):
        assert key in body


def test_tamil_uses_translation_when_available(client, translator):
    body = post(client, TAMIL_SCAM).json()
    assert body["translated"] is True and body["detected_language"] == "ta"
    assert body["tamil_limited"] is False and body["message"]["rule_probability"] is None
    # Tamil keyword evidence from the original text is still shown
    tamil_terms = [t for e in body["evidence"] for t in e["terms"]]
    assert "முடக்கப்படும்" in tamil_terms


def test_untranslated_indic_text_is_never_scored(client):
    assert STATE["translator"].status == "disabled"
    r = post(client, HINDI_SCAM)
    assert r.status_code == 503
    body = r.json()
    assert body["error_code"] == "TRANSLATION_UNAVAILABLE"
    assert body["params"]["lang"] == "hi" and "Hindi" in body["message_en"]


def test_tamil_falls_back_to_rule_mode_without_translator(client):
    body = post(client, TAMIL_SCAM).json()
    assert body["translated"] is False and body["tamil_limited"] is True and body["translation"] is None


def test_translator_loading_and_failure(client):
    old = STATE["translator"]
    try:
        loading = TranslatorService("none")
        loading.status = "loading"
        STATE["translator"] = loading
        r = post(client, HINDI_SCAM)
        assert r.status_code == 503 and r.json()["error_code"] == "TRANSLATOR_LOADING"

        broken = TranslatorService("none")
        broken.use(FakeTranslator({}))  # raises TranslationError for every text
        STATE["translator"] = broken
        r = post(client, HINDI_SCAM)
        assert r.status_code == 502 and r.json()["error_code"] == "TRANSLATION_FAILED"
    finally:
        STATE["translator"] = old


def test_english_and_url_inputs_skip_translation(client, translator):
    en = post(client, "see you at lunch tomorrow").json()
    url = post(client, "http://192.168.10.5/login").json()
    assert translator.calls == []
    assert en["translated"] is False and en["detected_language"] == "en"
    assert url["input_type"] == "url" and url["translated"] is False


def test_translated_result_exports_and_health(client, translator):
    result = post(client, HINDI_SCAM).json()
    r = client.post("/api/export/obsidian", json={"result": result, "language": "en"})
    assert r.status_code == 200
    h = client.get("/api/health").json()
    assert h["translator"] == "ready" and h["translator_model"] == "fake-translator"


def test_repeated_translation_is_served_from_the_lru_memo():
    import threading
    from collections import OrderedDict

    from app.translator import MEMO_SIZE, IndicTrans2Translator

    t = object.__new__(IndicTrans2Translator)  # skip the model load
    t._memo, t._memo_lock = OrderedDict(), threading.Lock()
    calls = []
    t.translate_many = lambda texts, lang: calls.append(texts) or ["hello"]
    assert t.translate("नमस्ते", "hi") == "hello" and t.translate("नमस्ते", "hi") == "hello"
    assert len(calls) == 1
    for i in range(MEMO_SIZE + 5):
        t.translate(f"text {i}", "hi")
    assert len(t._memo) == MEMO_SIZE
