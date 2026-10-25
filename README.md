# SENTRIX

**Detect the Threat. Reveal the Connection. Protect Everyone.**

SENTRIX checks whether an SMS, e-mail, link, screenshot or online shopping offer looks like a scam. It answers in plain words in six
languages (English, Tamil, Kannada, Hindi, Malayalam, Telugu), shows why, and draws the evidence as a threat graph. It is a university
ML project, built for people who are new to smartphones or can't read well. It gives warnings, not guarantees. Nothing you check is stored.

## Features

- **Message check:** pasted text, `.txt` / `.eml` / `.pdf` files, or a screenshot (OCR). A text model and a link model are combined with
  fixed rules (official-domain match, brand/link mismatch, sender type, shortened links, WhatsApp links) into one score with a visible breakdown.
- **Shopping offer check:** price against hand-verified brand prices and public Kaggle price statistics, plus payment red flags
  (UPI only, pay in advance, order by chat). Big "% off" and countdown timers alone are never flagged.
- **Plain-language results:** a one-line verdict, a risk level, up to three short reasons and what to do. Technical detail is one tap away.
- **Threat graph:** a simple view and a full view (message, links, websites, red flags, verdict) with export to PNG.
- **Six languages:** Indian-script messages are translated to English (AI4Bharat IndicTrans2) and then analysed.
- **Welcome page** with large language buttons and a read-aloud button, **safety tips**, a Report-a-scam / 1930 help button, history in the browser only,
  PDF / Markdown (Obsidian) report export, and a metrics page.

## Measured results

All numbers come from `backend/models/*.json`. More tables and caveats are in [docs/DETAILS.md](docs/DETAILS.md).

| Test | n | Precision | Recall | F1 |
|---|---|---|---|---|
| English text model, held-out 20% test split | 1,831 | 0.987 | 0.980 | 0.983 |
| URL model (RandomForest) | – | 0.996 | 0.927 | 0.961 (0.900 on a domain-disjoint split) |
| Full pipeline, English test split | 1,831 | 0.984 | 0.980 | 0.982 |
| Full pipeline, Hindi test (via translation) | 1,164 | 0.975 | 0.681 | 0.802 |

- The e-mail scores are inflated: the genuine and phishing mails come from different sources and years.
- The Hindi test set is machine-translated 2012-era UK SMS. It shows robustness to translation, not accuracy on real Indian Hindi messages.
- **Not yet evaluated:** the shopping check (only 5 genuine screenshots, which were seen before the weights were fixed), and Tamil, Kannada,
  Malayalam and Telugu messages.
- Tests: 149 backend (pytest) and 31 frontend (Vitest).

## Tech stack

| Part | Versions |
|---|---|
| Backend | Python 3.14 (3.12–3.14 tested), FastAPI 0.143.5, Uvicorn 0.54.0, Pydantic 2.14.1, slowapi 0.1.10, tldextract 5.4.0 |
| ML | scikit-learn 1.9.1 (TF-IDF, LogisticRegression, MultinomialNB, RandomForest), pandas 3.0.6, numpy 2.5.4, scipy 1.18.1, joblib 1.6.0, openpyxl 3.1.5 |
| Files and OCR | Tesseract (system package), Pillow 13.0.0, pypdf 6.21.2, pypdfium2 5.14.0 |
| Translation (optional) | IndicTrans2 via PyTorch and transformers, see `backend/requirements-translate.txt` |
| Frontend | Next.js 16.4.2 (App Router), React 19.3.0, TypeScript 5, Tailwind CSS 4, Radix UI 1.8.1, lucide-react, next-themes, TanStack Query 5, react-hook-form 7 + zod 4 |
| Graph and export | Cytoscape 3.34 + fcose, Recharts 3.10, jsPDF 4.2, html-to-image |
| Frontend tests | Vitest 3, Testing Library, jsdom |

## Run it locally (Linux / WSL; Node 20+)

```bash
# backend
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
# the trained models are not in git: see "Rebuild models and data" below, then
.venv/bin/uvicorn app.main:app --port 8000

# frontend (second terminal)
cd frontend
npm install
npm run dev            # http://localhost:3000, API docs at http://localhost:8000/docs
```

`./start.sh` starts both. It binds to all interfaces and prints the address to open from Windows when you run under WSL. The frontend reads
the API address from `NEXT_PUBLIC_API_URL` (see `frontend/.env.example`).

Optional extras (details in [docs/DETAILS.md](docs/DETAILS.md)): `sudo apt install tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-kan tesseract-ocr-mal tesseract-ocr-tam tesseract-ocr-tel`
for screenshots and scanned PDFs; `requirements-translate.txt` plus a Hugging Face token in `backend/.env` (`HF_TOKEN=...`, git-ignored) for non-English messages.

Checks: `cd backend && .venv/bin/python -m pytest`, and `cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run build`.

## Rebuild models and data

The Kaggle files and the trained `.joblib` models are git-ignored. Download the datasets listed in docs/DETAILS.md §2 (also shown on the app's Features page) into `backend/data/kaggle/`
(file names are in docs/DETAILS.md §1–2), then:

```bash
cd backend
.venv/bin/python ml/inspect_data.py     # dataset report
.venv/bin/python ml/train.py            # writes models/*.joblib and models/metrics.json
.venv/bin/python ml/evaluate_pipeline.py   # full-pipeline results
.venv/bin/python ml/build_price_stats.py   # brand price statistics (three Kaggle price datasets in data/kaggle_prices/)
```

`notebooks/retrain_kaggle.ipynb` does the same on Kaggle or Colab. The editable rule data (official domains, shorteners, reference prices) has defaults in `backend/app/*.default.json`.

## Limitations

- Scores are model estimates on public, mostly English and dated data (SMS from about 2012, genuine e-mail from 2002). Newer scam styles are under-represented.
- Non-English messages are scored after machine translation, which loses meaning. Tamil falls back to keyword rules when the translator is off.
- Shopping reference prices are few, and the Kaggle price statistics are from 2023. The shopping check is rule-based and not yet evaluated.
- OCR can misread characters, so the review box before analysis matters. A voice for read-aloud depends on the device.
- The URL model has few genuine examples, so ordinary long links can look suspicious.

## Credits

Built by **Kanishkar S** (RA2411026050169): design, ML and development.
Faculty coordinator: **Dr. Sudharshan**, Associate Professor, Department of Electronics and Communication Engineering.
SRM Institute of Science and Technology, Tiruchirappalli. Datasets belong to their Kaggle authors and licences.
