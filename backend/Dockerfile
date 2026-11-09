# syntax=docker/dockerfile:1
# SENTRIX backend — Hugging Face Space (Docker SDK, port 7860). Build context = this backend/ folder.
#   docker build -t sentrix-api .           (optional: --secret id=HF_TOKEN,env=HF_TOKEN to pre-download IndicTrans2)
#   docker run -p 7860:7860 --env-file .env sentrix-api
# Run-time env (Space "Variables and secrets"):
#   HF_TOKEN         token whose account accepted the ai4bharat/indictrans2 terms (secret; also used at build time)
#   ALLOWED_ORIGINS  comma-separated frontend origins, e.g. https://sentrix.vercel.app (without it only localhost)
#   TRANSLATOR       indictrans2 (default) | none
# Same Python minor + Debian release as the dev machine (Python 3.14.4, Tesseract 5.5.0).
FROM python:3.14.4-slim-trixie

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HOME=/home/user PATH=/home/user/.local/bin:$PATH \
    HF_HOME=/home/user/.cache/huggingface TRANSLATOR=indictrans2

# OCR (/api/extract): the tesseract binary + every pack app/ocr.py uses (eng tam kan hin mal tel, osd for rotation/script).
# build-essential: IndicTransToolkit has no wheel and is compiled during pip install.
RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr tesseract-ocr-osd tesseract-ocr-eng tesseract-ocr-tam tesseract-ocr-kan \
        tesseract-ocr-hin tesseract-ocr-mal tesseract-ocr-tel \
        build-essential \
    && rm -rf /var/lib/apt/lists/*

# non-root user (uid 1000 is what Hugging Face Spaces runs as)
RUN useradd -m -u 1000 user
USER user
RUN mkdir -p /home/user/app/data
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --user -r requirements.txt

# Translator model + tokenizer (IndicTrans2 indic->en 200M, ~0.9 GB, gated) downloaded at build time so a start-up only
# reads it from disk. Needs the HF_TOKEN build secret; without it the app downloads the model on first start instead.
# (No NLTK data is used anywhere; tldextract uses its bundled offline suffix list.)
RUN --mount=type=secret,id=HF_TOKEN,mode=0444,required=false \
    python -c "import os; from huggingface_hub import snapshot_download; \
p = '/run/secrets/HF_TOKEN'; t = open(p).read().strip() if os.path.exists(p) else None; \
snapshot_download('ai4bharat/indictrans2-indic-en-dist-200M', token=t)" \
    || echo "WARNING: IndicTrans2 not downloaded at build time (no/invalid HF_TOKEN secret); it will download at start-up"

# code + trained models (text_lr / text_nb / url_model .joblib and their metrics / eval JSON)
COPY --chown=user app/ app/
COPY --chown=user models/ models/

# fail the build (not the first request) if a model file, a pinned version or an OCR pack is missing
RUN python -c "\
from app.analyzer import Models; import sklearn; m = Models.load(); \
t = m.metrics.get('sklearn_version'); assert t in (None, sklearn.__version__), f'models trained with sklearn {t}'; \
from app import ocr; need = {'eng','tam','kan','hin','mal','tel','osd'}; have = ocr.installed_langs(); \
assert ocr.available() and need <= have, f'OCR packs missing: {need - have}'; print('build check ok:', sorted(have))"

EXPOSE 7860
HEALTHCHECK --interval=60s --timeout=10s --start-period=180s \
    CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:7860/health', timeout=8)" || exit 1

# one worker = one translator instance in memory; --proxy-headers so the rate limit sees the visitor, not the HF proxy
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "1", \
     "--proxy-headers", "--forwarded-allow-ips=*"]
