"""Pydantic request/response models."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

MAX_CHARS = 5000


class ErrorResponse(BaseModel):
    error_code: str
    message_en: str
    message_ta: str
    params: dict[str, str] = Field(default_factory=dict, description="values the UI fills into its own template")


class AnalyzeRequest(BaseModel):
    text: str = Field(description=f"SMS / e-mail text or a URL (max {MAX_CHARS} characters)")
    type: Literal["auto", "message", "url"] = "auto"
    sender: Optional[str] = Field(None, max_length=40, description="optional sender as shown on the phone, e.g. "
                                  "AX-HDFCBK (DLT header) or +91 98765 43210; evidence, not proof")
    as_message: bool = Field(False, description="analyse as a message even when the text looks like a copied web page")

    model_config = ConfigDict(json_schema_extra={"examples": [
        {"text": "URGENT: your KYC expires today. Update at http://secure-kyc-update.example/verify", "type": "auto"},
        {"text": "உங்கள் வங்கி கணக்கு முடக்கப்படும். உடனே இணைப்பை கிளிக் செய்யவும்: http://secure-kyc-update.example",
         "type": "auto"},
        {"text": "http://192.168.10.5/login", "type": "url"},
    ]})


class Evidence(BaseModel):
    id: str
    kind: str
    label_en: str
    label_ta: str
    detail_en: str
    detail_ta: str
    source: str = Field(description="graph node id the evidence was extracted from (message or url)")
    terms: list[str] = []


class TopTerm(BaseModel):
    term: str
    weight: float


class MessageResult(BaseModel):
    probability: Optional[float] = None
    model_probability: Optional[float] = None
    rule_probability: Optional[float] = None
    top_terms: list[TopTerm] = []


class UrlResult(BaseModel):
    id: str
    url: str
    domain: str
    probability: float
    features: dict[str, int]
    shortener: bool = Field(False, description="on the editable shortener list: destination hidden, model score ignored")
    chat_link: bool = Field(False, description="a WhatsApp chat link such as wa.me")
    evidence: list[Evidence] = []


class GraphNode(BaseModel):
    id: str
    type: Literal["message", "url", "domain", "evidence", "assessment", "report"]
    label_en: str
    label_ta: str
    detail_en: str = ""
    detail_ta: str = ""
    probability: Optional[float] = None


class GraphEdge(BaseModel):
    source: str
    target: str
    label_en: str
    label_ta: str


class Graph(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class Report(BaseModel):
    summary_en: str
    summary_ta: str
    masked_text: str


class ScoreAdjustment(BaseModel):
    kind: Literal["url_risk", "official_link", "brand_mismatch", "sender_dlt", "sender_mobile",
                  "shortener_floor", "shortener_word", "whatsapp_claim"]
    points: float
    params: dict[str, str] = {}


class ScoreBreakdown(BaseModel):
    rule: Literal["combined"] = "combined"
    base: float = Field(description="message probability (or URL probability for a URL-only input), 0-1")
    base_source: Literal["message", "url", "shortener"]
    adjustments: list[ScoreAdjustment] = []
    final: float
    clipped: bool = False


class PageDetected(BaseModel):
    kind: Literal["shopping_page"]
    score: int
    cues: list[str]
    message_analyzed: bool = Field(description="false: no message verdict was computed (re-send with as_message=true)")


class AnalyzeResponse(BaseModel):
    id: str
    created_at: str
    input_type: Literal["message", "url"]
    language: Literal["english", "tamil", "mixed", "kannada", "hindi", "malayalam", "telugu"]
    verdict: Literal["scam", "suspicious", "safe"]
    verdict_en: str
    verdict_ta: str
    explanation_en: str
    explanation_ta: str
    probability: float
    probability_rule_en: str
    probability_rule_ta: str
    tamil_limited: bool
    tamil_notice_en: Optional[str] = None
    tamil_notice_ta: Optional[str] = None
    message: MessageResult
    urls: list[UrlResult]
    evidence: list[Evidence]
    graph: Graph
    report: Report
    data_source: str
    model_version: str
    disclaimer_en: str
    disclaimer_ta: str
    # translate-then-analyse (defaults keep results saved before this change valid)
    detected_language: Literal["en", "ta", "kn", "hi", "ml", "te"] = Field(
        "en", description="script detected from Unicode ranges; romanised text counts as English")
    translated: bool = Field(False, description="true when the text model scored an English translation")
    original_text: str = Field("", description="the submitted text, masked like the report")
    translation: Optional[str] = Field(None, description="English translation the text model scored (masked)")
    translator: Optional[str] = None
    # Phase 3B (defaults keep older saved results valid)
    score_breakdown: Optional[ScoreBreakdown] = None
    page_detected: Optional[PageDetected] = Field(None, description="the text looks like a copied web / shopping page")
    sender_type: Optional[Literal["dlt", "mobile", "other"]] = None
    brands: list[str] = []


class ExportRequest(BaseModel):
    result: AnalyzeResponse
    language: Literal["en", "ta"] = "en"


class FeedbackRequest(BaseModel):
    consent: bool = Field(description="must be true: the user agreed to send the masked text, result and correction")
    result_id: str = Field(max_length=32)
    masked_text: str = Field(max_length=MAX_CHARS, description="the result's masked text (masked again on the server)")
    predicted_verdict: Literal["scam", "suspicious", "safe"]
    predicted_probability: Optional[float] = Field(None, ge=0, le=1)
    correction: Literal["scam", "suspicious", "safe"]
    detected_language: Optional[Literal["en", "ta", "kn", "hi", "ml", "te"]] = None
    model_version: Optional[str] = Field(None, max_length=64)


class FeedbackResponse(BaseModel):
    saved: bool


class ExtractResponse(BaseModel):
    text: str = Field(description="extracted text, RAW (the user reviews it; masking is applied where results are stored)")
    source_type: Literal["txt", "eml", "pdf", "image"]
    ocr_used: bool = False
    ocr_confidence: Optional[float] = Field(None, description="0-100, mean word confidence weighted by word length")
    low_confidence: bool = False
    ocr_lang: Optional[str] = Field(None, description="Tesseract language pack(s) that won, e.g. kan+eng")
    detected_language: Literal["en", "ta", "kn", "hi", "ml", "te"] = "en"
    sender: Optional[str] = Field(None, description="DLT header or number read from a screenshot's header line")
    sender_type: Optional[Literal["dlt", "mobile", "other"]] = None
    removed: list[str] = Field([], description="phone-UI lines removed from a screenshot (status bar, time, buttons)")
    pages: Optional[int] = None
    truncated: bool = False
    warnings: list[str] = Field([], description="LOW_CONFIDENCE, TRUNCATED, PDF_PAGE_LIMIT, ROTATION_FIXED, "
                                                "OCR_LANG_PACK_MISSING, OCR_UNAVAILABLE")


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    models_loaded: bool
    ocr_available: bool = False
    ocr_langs: list[str] = []
    translator: Literal["disabled", "loading", "ready", "failed"] = "disabled"
    translator_model: Optional[str] = None
    model_version: Optional[str] = None
    sklearn_version: str
    trained_sklearn_version: Optional[str] = None


class ShoppingRequest(BaseModel):
    text: str = Field("", max_length=MAX_CHARS, description="offer text: OCR of a screenshot or a pasted ad")
    url: Optional[str] = Field(None, max_length=2048, description="optional shop / product link")


class ShoppingAdjustment(BaseModel):
    kind: Literal["price_impossible", "impossible_floor", "stats_floor", "price_far_below", "price_far_below_usual", "price_below", "payment", "personal_payee", "dm_to_order", "price_and_payment",
                  "urgency", "shop_link", "official_link", "marketplace_screen"]
    points: float
    params: dict[str, str] = {}


class ShoppingInfo(BaseModel):
    kind: str
    params: dict[str, str] = {}


class ShoppingReference(BaseModel):
    kind: Literal["product", "brand_stats"]
    label: str
    genuine_low: float
    source: str
    checked_on: str


class ShoppingResponse(BaseModel):
    verdict: Literal["fake", "careful", "ok"]
    score: float
    main: Literal["price_far_below", "price_usual", "price_below", "payment", "link", "fake", "careful", "ok"]
    product: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    price: Optional[float] = None
    mrp: Optional[float] = None
    discount_pct: Optional[int] = None
    price_unclear: bool = False
    reference: Optional[ShoppingReference] = None
    ratio: Optional[float] = None
    marketplace: Optional[str] = None
    masked_text: str = Field("", description="the offer text, masked like the message report (for browser history)")
    adjustments: list[ShoppingAdjustment] = []
    info: list[ShoppingInfo] = []
    prototype: bool = True
