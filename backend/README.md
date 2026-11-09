---
title: SENTRIX API
emoji: 🛡️
colorFrom: blue
colorTo: cyan
sdk: docker
app_port: 7860
pinned: false
---

# SENTRIX API

Backend (FastAPI + scikit-learn) of SENTRIX, an explainable scam-message, link and fake-shopping-offer checker
with OCR for screenshots and Indic → English translation (IndicTrans2).

- Health check: `/health` (same as `/api/health`)
- API docs: `/docs`
- Main endpoints: `POST /api/analyze`, `POST /api/extract` (file / screenshot, raw body), `POST /api/shopping-check`,
  `GET /api/metrics`

## Space settings

| Name | Kind | Value |
| --- | --- | --- |
| `HF_TOKEN` | secret | Hugging Face token whose account accepted the `ai4bharat/indictrans2-indic-en-dist-200M` terms |
| `ALLOWED_ORIGINS` | variable | Frontend origin(s), comma-separated, e.g. `https://sentrix.vercel.app` |
| `TRANSLATOR` | variable (optional) | `indictrans2` (default) or `none` |

Uploaded files are processed in memory and never stored. History is kept in the visitor's browser, not on the server.
The trained model files in `models/` must be pushed with the Space (Git LFS / Xet for `*.joblib`).
