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


class ExportRequest(BaseModel):
    result: AnalyzeResponse
    language: Literal["en", "ta"] = "en"


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    models_loaded: bool
    translator: Literal["disabled", "loading", "ready", "failed"] = "disabled"
    translator_model: Optional[str] = None
    model_version: Optional[str] = None
    sklearn_version: str
    trained_sklearn_version: Optional[str] = None
