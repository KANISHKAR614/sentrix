"""SENTRIX FastAPI app.  Run:  uvicorn app.main:app --reload --port 8000"""
from __future__ import annotations

import json
import os
import time
from urllib.parse import unquote
from contextlib import asynccontextmanager
from pathlib import Path

import sklearn
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.exceptions import HTTPException as StarletteHTTPException

from .analyzer import MAX_URLS, MODELS_DIR, Models, TranslationUnavailable, analyze, analyze_url
from .i18n_text import ERRORS
from .obsidian import build_zip
from starlette.concurrency import run_in_threadpool

from . import ocr
from .extract import MAX_UPLOAD, ExtractError, extract
from .features import find_urls, mask_text
from .schemas import (MAX_CHARS, ShoppingRequest, ShoppingResponse, AnalyzeRequest, AnalyzeResponse, ErrorResponse, ExportRequest, ExtractResponse,
                      FeedbackRequest, FeedbackResponse, HealthResponse)
from .script_detect import LANGUAGE_NAME
from . import scoring, shopping
from .shopping import check_offer
from .translator import TranslatorService


def _load_env_file(path: Path) -> None:
    """Read KEY=VALUE lines from backend/.env (HF_TOKEN, TRANSLATOR); real environment variables win."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(Path(__file__).resolve().parents[1] / ".env")

RATE = "30/minute"
FEEDBACK_FILE = Path(__file__).resolve().parents[1] / "data" / "feedback" / "feedback.jsonl"  # git-ignored
STATE: dict = {"models": None, "error": None, "translator": TranslatorService("none")}


class ApiError(Exception):
    def __init__(self, status: int, code: str, **fmt):
        self.status, self.code, self.fmt = status, code, fmt


def _err(status: int, code: str, **fmt) -> JSONResponse:
    e = ERRORS[code]
    body = ErrorResponse(error_code=code, message_en=e["en"].format(**fmt), message_ta=e["ta"].format(**fmt),
                         params={k: str(v) for k, v in fmt.items()})
    return JSONResponse(status_code=status, content=body.model_dump())


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        m = Models.load()
        STATE["models"] = m
        print(f"[SENTRIX] models loaded: version {m.metrics.get('model_version')} "
              f"(trained {m.metrics.get('training_date')}, data_source={m.metrics.get('data_source')})")
        trained = m.metrics.get("sklearn_version")
        if trained and trained != sklearn.__version__:
            print(f"[SENTRIX] WARNING: models trained with scikit-learn {trained}, installed {sklearn.__version__}. "
                  "Install the pinned version or retrain.")
    except FileNotFoundError:
        STATE["error"] = "missing"
        print(f"[SENTRIX] models not found in {MODELS_DIR}. Run:  python ml/train.py")
    translator = TranslatorService()  # TRANSLATOR env var: indictrans2 (default) | none
    STATE["translator"] = translator
    translator.start(background=True)
    yield


limiter = Limiter(key_func=get_remote_address)
app = FastAPI(
    title="SENTRIX API",
    description="Intelligent Scam Detection and Threat Intelligence Network – explainable scam scoring for "
                "SMS / e-mail text and URLs, with English and Tamil output. Text is processed in memory only.",
    version="1.0.0",
    lifespan=lifespan,
    responses={400: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 502: {"model": ErrorResponse},
               503: {"model": ErrorResponse}},
)
app.state.limiter = limiter
# Production: ALLOWED_ORIGINS="https://your-app.vercel.app,https://www.example.com" (comma-separated) allows only
# those sites (CORS_ORIGINS is still read as an older name). Without it (local development) localhost and the WSL IP
# on port 3000 are allowed.
_cors_origins = [o.strip().rstrip("/") for o in
                 (os.environ.get("ALLOWED_ORIGINS") or os.environ.get("CORS_ORIGINS") or "").split(",") if o.strip()]
_cors = ({"allow_origins": _cors_origins} if _cors_origins else
         {"allow_origins": ["http://localhost:3000", "http://127.0.0.1:3000"],
          "allow_origin_regex": r"http://[^/]+:3000"})  # e.g. the WSL IP when opened from Windows
app.add_middleware(CORSMiddleware, **_cors, allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["X-Process-Time", "Content-Disposition"])


@app.middleware("http")
async def process_time(request: Request, call_next):
    t0 = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time"] = f"{(time.perf_counter() - t0) * 1000:.1f}ms"
    return response


@app.exception_handler(ApiError)
async def _api_error(_: Request, exc: ApiError):
    return _err(exc.status, exc.code, **exc.fmt)


@app.exception_handler(TranslationUnavailable)
async def _translation(_: Request, exc: TranslationUnavailable):
    if exc.reason:
        print(f"[SENTRIX] {exc}")
    status = 502 if exc.code == "TRANSLATION_FAILED" else 503
    return _err(status, exc.code, language=LANGUAGE_NAME.get(exc.lang, exc.lang).title(), lang=exc.lang)


@app.exception_handler(RateLimitExceeded)
async def _rate(_: Request, __: RateLimitExceeded):
    return _err(429, "RATE_LIMITED")


@app.exception_handler(RequestValidationError)
async def _validation(_: Request, exc: RequestValidationError):
    detail = "; ".join(f"{'.'.join(str(p) for p in e['loc'][1:])}: {e['msg']}" for e in exc.errors())[:300]
    return _err(400, "VALIDATION_ERROR", detail=detail)


@app.exception_handler(StarletteHTTPException)
async def _http(_: Request, exc: StarletteHTTPException):
    return _err(exc.status_code, "NOT_FOUND" if exc.status_code == 404 else "INTERNAL")


def _models() -> Models:
    if STATE["models"] is None:
        raise ApiError(503, "MODELS_MISSING")
    return STATE["models"]


@app.get("/health", response_model=HealthResponse, tags=["system"])
@app.get("/api/health", response_model=HealthResponse, tags=["system"])
def health():
    """Liveness + readiness: models loaded, OCR language packs, translator state. `/health` is the deployment probe."""
    m = STATE["models"]
    tr = STATE["translator"]
    return HealthResponse(status="ok" if m else "degraded", models_loaded=m is not None,
                          ocr_available=ocr.available(), ocr_langs=sorted(ocr.installed_langs() - {"osd"}),
                          translator=tr.status, translator_model=tr.name,
                          model_version=m.metrics.get("model_version") if m else None,
                          sklearn_version=sklearn.__version__,
                          trained_sklearn_version=m.metrics.get("sklearn_version") if m else None)


@app.post("/api/analyze", response_model=AnalyzeResponse, tags=["analysis"])
@limiter.limit(RATE)
def analyze_endpoint(request: Request, body: AnalyzeRequest):
    """Score a message or URL. `auto` uses the URL lane when the whole input is one URL, otherwise the
    message lane plus the URL lane for every URL in the text. Final score = the transparent combined score (see README).
    Tamil, Kannada, Hindi, Malayalam and Telugu messages are translated to English first (translate-then-analyse);
    without a translator they get a 503 TRANSLATION_UNAVAILABLE instead of an English-model score
    (Tamil keeps its keyword-rule mode)."""
    text = body.text.strip()
    if not text:
        raise ApiError(400, "EMPTY_INPUT")
    if len(text) > MAX_CHARS:
        raise ApiError(400, "INPUT_TOO_LONG")
    if body.type == "url" and any(c.isspace() for c in text):
        raise ApiError(400, "INVALID_URL")
    return analyze(_models(), text, body.type, translator=STATE["translator"], sender=body.sender, as_message=body.as_message)


@app.post("/api/export/obsidian", tags=["export"], response_class=Response,
          responses={200: {"content": {"application/zip": {}}, "description": "Zip of Obsidian Markdown notes"}})
@limiter.limit(RATE)
def export_obsidian(request: Request, body: ExportRequest):
    """Turn an analysis result into Obsidian notes (one per graph node, wikilinks = graph edges)."""
    data, filename = build_zip(body.result.model_dump(), body.language)
    return Response(content=data, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@app.exception_handler(ExtractError)
async def _extract_error(_: Request, exc: ExtractError):
    return _err(exc.status, exc.code, max_mb=MAX_UPLOAD // (1024 * 1024), **exc.fmt)


@app.post("/api/extract", response_model=ExtractResponse, tags=["analysis"],
          openapi_extra={"requestBody": {"required": True, "content": {"application/octet-stream": {
              "schema": {"type": "string", "format": "binary"}}}}})
@limiter.limit("10/minute")
async def extract_endpoint(request: Request, ui_lang: str = "en"):
    """Read the text out of a file: .txt, .eml (subject + body), .pdf (text layer; scanned pages by OCR) or a PNG / JPG /
    WebP screenshot (OCR). Send the file as the raw request body (`X-Filename` header = original name, `ui_lang` query =
    interface language, used to pick OCR language packs). The file is processed in memory only – never written to disk –
    and the text is returned raw so the user can check and correct it before it goes to /api/analyze."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_UPLOAD:
        raise ApiError(413, "FILE_TOO_LARGE", max_mb=MAX_UPLOAD // (1024 * 1024))
    buf = bytearray()
    async for chunk in request.stream():   # read at most MAX_UPLOAD+ bytes, in memory
        buf += chunk
        if len(buf) > MAX_UPLOAD:
            raise ApiError(413, "FILE_TOO_LARGE", max_mb=MAX_UPLOAD // (1024 * 1024))
    if not buf:
        raise ApiError(400, "NO_FILE")
    name = unquote(request.headers.get("x-filename", ""))[:200]
    return await run_in_threadpool(extract, bytes(buf), name, ui_lang if ui_lang in ocr.PACK else "en")


@app.post("/api/feedback", response_model=FeedbackResponse, tags=["analysis"])
@limiter.limit("10/minute")
def feedback(request: Request, body: FeedbackRequest):
    """"Wrong result? Report it": with the user's consent, append the MASKED text, the predicted verdict and the
    user's correction to a local file for the team to review. Nothing is retrained automatically."""
    if not body.consent:
        raise ApiError(400, "CONSENT_REQUIRED")
    FEEDBACK_FILE.parent.mkdir(parents=True, exist_ok=True)
    row = {"received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "result_id": body.result_id,
           "masked_text": mask_text(body.masked_text), "predicted_verdict": body.predicted_verdict,
           "predicted_probability": body.predicted_probability, "correction": body.correction,
           "detected_language": body.detected_language, "model_version": body.model_version}
    with FEEDBACK_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")
    return FeedbackResponse(saved=True)


@app.post("/api/shopping-check", response_model=ShoppingResponse, tags=["analysis"])
@limiter.limit(RATE)
def shopping_check(request: Request, body: ShoppingRequest):
    """Shopping Scam Check (prototype, rule-based, not yet evaluated): fixed points for a well-known brand at an
    impossible price, payment red flags, urgency and the shop link. In memory only; nothing is stored."""
    text = body.text.strip()
    url = (body.url or "").strip()
    if not text and not url:
        raise ApiError(400, "EMPTY_INPUT")
    if url and any(c.isspace() for c in url):
        raise ApiError(400, "INVALID_URL")
    links = list(dict.fromkeys(find_urls(text)[:MAX_URLS] + ([url] if url else [])))
    res = check_offer(text + ("\n" + url if url else ""), [analyze_url(_models(), u) for u in links])
    res["masked_text"] = mask_text((text + ("\n" + url if url else "")).strip())
    return res


@app.get("/api/metrics", tags=["system"])
def metrics():
    """Training metrics (English test set), file roles, overlap check, the real-world evaluation and the
    per-language evaluations if present."""
    m = _models()
    out = dict(m.metrics)
    real = MODELS_DIR / "real_eval.json"
    out["real_eval"] = json.loads(real.read_text(encoding="utf-8")) if real.exists() else None
    # per-language translate-then-analyse results written by ml/evaluate_language.py ({} until one is run)
    lang = MODELS_DIR / "language_eval.json"
    out["language_eval"] = json.loads(lang.read_text(encoding="utf-8")) if lang.exists() else {}
    # full-pipeline before/after measurements (ml/evaluate_pipeline.py) and the scoring rule they refer to
    pipe = MODELS_DIR / "pipeline_eval.json"
    out["pipeline_eval"] = json.loads(pipe.read_text(encoding="utf-8")) if pipe.exists() else {}
    out["scoring"] = {"rule": "combined", "weights": scoring.WEIGHTS}
    # Shopping Scam Check (ml/evaluate_shopping.py): counts only until there are enough real labelled examples
    shop = MODELS_DIR / "shopping_eval.json"
    out["shopping_eval"] = json.loads(shop.read_text(encoding="utf-8")) if shop.exists() else None
    out["shopping_weights"] = shopping.WEIGHTS
    return out
