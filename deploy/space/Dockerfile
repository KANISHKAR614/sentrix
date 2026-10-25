# SENTRIX backend for a Hugging Face Space (Docker SDK, free CPU, port 7860).
#
# This Space repo needs only three things: this Dockerfile, README.md (front matter), and the three trained models at the root:
#   text_lr.joblib  text_nb.joblib  url_model.joblib      (git-ignored on GitHub, so uploaded here by hand)
# The code is cloned from GitHub at build time with a read-only token. Space secrets used:
#   GH_TOKEN  read-only GitHub token (build time)     HF_TOKEN  Hugging Face token that accepted the IndicTrans2 terms (build + run time)
#   CORS_ORIGINS  the Vercel site, e.g. https://sentrix.vercel.app  (run time; without it only localhost is allowed)
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/home/user/.cache/huggingface TRANSLATOR=indictrans2

RUN apt-get update && apt-get install -y --no-install-recommends \
        git build-essential \
        tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd tesseract-ocr-tam tesseract-ocr-kan \
        tesseract-ocr-hin tesseract-ocr-mal tesseract-ocr-tel \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
USER user
ENV PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user/app

# code (the token never reaches the image: it is read from a build secret and the .git folder is deleted)
RUN --mount=type=secret,id=GH_TOKEN,mode=0444,required=true \
    git clone --depth 1 "https://x-access-token:$(cat /run/secrets/GH_TOKEN)@github.com/KANISHKAR614/sentrix.git" repo \
    && rm -rf repo/.git

WORKDIR /home/user/app/repo/backend
RUN pip install --user -r requirements.txt \
    && pip freeze > /tmp/constraints.txt \
    && pip install --user -r requirements-translate.txt -c /tmp/constraints.txt

# IndicTrans2 (~0.9 GB, gated) is downloaded once, at build time, so a restart only loads it from disk
RUN --mount=type=secret,id=HF_TOKEN,mode=0444,required=false \
    python -c "import os; from huggingface_hub import snapshot_download; \
t = open('/run/secrets/HF_TOKEN').read().strip() if os.path.exists('/run/secrets/HF_TOKEN') else None; \
snapshot_download('ai4bharat/indictrans2-indic-en-dist-200M', token=t)" \
    || echo "IndicTrans2 not cached at build time; it will be downloaded at start-up"

COPY --chown=user text_lr.joblib text_nb.joblib url_model.joblib models/

EXPOSE 7860
HEALTHCHECK --interval=60s --timeout=10s --start-period=180s \
    CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:7860/api/health', timeout=8)" || exit 1

# one worker = one translator instance (the model is held once); --proxy-headers so rate limits count the real visitor, not the proxy
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips=*"]
