# SENTRIX – Intelligent Scam Detection and Threat Intelligence Network

> **Detect the Threat. Reveal the Connection. Protect Everyone.**
> மோசடியைக் கண்டறி · தொடர்பை வெளிப்படுத்து · அனைவரையும் காப்பாற்று

SENTRIX is a university ML project. A user pastes an SMS, an e-mail or a URL. Models trained on real Kaggle data return a scam
probability, the evidence behind it, an interactive threat graph and a report. The whole interface and every generated
result are available in **English and Tamil**. There is no login, no user accounts and no database. Submitted text is analysed in memory and never stored.

---

## 1. Run it on Windows (PowerShell)

Prerequisites: **Python 3.12+** (3.12–3.14 tested) and **Node.js 20+**.

```powershell
# --- backend --------------------------------------------------------------
cd sentrix\backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# copy (never move) your Kaggle files into data\kaggle
New-Item -ItemType Directory -Force data\kaggle | Out-Null
Copy-Item D:\spam.csv.xlsx, D:\data_extracted_easy_ham.csv.xlsx, D:\data_extracted_hard_ham.csv.xlsx, `
          D:\phishing.csv.xlsx, D:\phishing_features.csv.xlsx, D:\data-en-hi-de-fr.csv.xlsx data\kaggle\

python ml\inspect_data.py        # dataset report + role table
python ml\train.py               # trains, writes models\*.joblib + models\metrics.json
python -m pytest                 # 30 API tests (translation tests use a fake translator)
uvicorn app.main:app --reload --port 8000
```

### Optional: analysing Tamil, Kannada, Hindi, Malayalam and Telugu messages (translate-then-analyse)

The models are trained on English, so a message in an Indian script is first translated to English with
[AI4Bharat IndicTrans2](https://huggingface.co/ai4bharat/indictrans2-indic-en-dist-200M) (indic→en, distilled 200M) and
the English text model scores the translation. Links are always taken from the original message.

1. On Hugging Face, open the model page above and accept its terms (the model is gated), then create an access token.
2. Put it in `backend/.env` (git-ignored):  `HF_TOKEN=hf_...`
3. Install the extra packages into the backend venv without changing the core pins (WSL / Linux):
   ```bash
   .venv/bin/pip freeze > /tmp/sentrix-constraints.txt
   .venv/bin/pip install -r requirements-translate.txt -c /tmp/sentrix-constraints.txt
   ```
   This adds CPU-only PyTorch (~200 MB download). IndicTransToolkit is built from source on Python 3.14 (needs gcc;
   there is no Windows wheel, so use WSL).
4. Start the API. The model (~0.9 GB) downloads once to `~/.cache/huggingface` and loads in the background in a few
   seconds; `GET /api/health` shows `"translator": "loading" | "ready" | "failed"`. A translation takes ~2–3 s on CPU.

| Env variable | Values | Default |
|---|---|---|
| `TRANSLATOR` | `indictrans2` · `none` | `indictrans2` |
| `HF_TOKEN` | Hugging Face access token | – |

Without a translator (`TRANSLATOR=none`, packages missing or still loading) a Kannada / Hindi / Malayalam / Telugu message
gets a clear `503 TRANSLATION_UNAVAILABLE` (or `TRANSLATOR_LOADING`) instead of an English-model score. Tamil keeps the
older keyword-rule mode. Romanised text ("Tanglish", Hinglish) is Latin script and is treated as English.

```powershell
# --- frontend (second terminal) ------------------------------------------
cd sentrix\frontend
npm install
npm run build                    # production check
npm run dev                      # http://localhost:3000
```

Open **http://localhost:3000** (app) and **http://localhost:8000/docs** (API docs).
The frontend reads the API URL from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Copy `.env.example` to `.env.local` to change it.

---

## 2. Dataset file roles (decided from the actual columns)

| File | Actual content | Role | Rows in file → used |
|---|---|---|---|
| `spam.csv.xlsx` | `v1` = ham/spam, `v2` = text, 3 empty `Unnamed` cols | SMS text (ham→0, spam→1) | 5,572 → 5,125 |
| `data_extracted_easy_ham.csv.xlsx` | e-mail headers + `Body`, no label column | legit e-mails (0) | 5,675 rows = 2,333 real e-mails → 2,197 |
| `data_extracted_hard_ham.csv.xlsx` | same schema | legit e-mails (0) | 16,317 rows = 245 real e-mails → 228 |
| `phishing.csv.xlsx` | same e-mail schema (not URLs) | phishing e-mails (1) | 2,239 rows = 2,212 real e-mails → 1,605 |
| `phishing_features.csv.xlsx` | raw `url` + 11 feature columns + `label` | URL lane | 160,064 (159,244 phishing / 820 legit) → 60,000 (capped) |
| `data-en-hi-de-fr.csv.xlsx` | `labels`, `text`, `text_hi`, `text_de`, `text_fr` | **EXCLUDED** | 5,572 → 0 |
| ham e-mail bodies (derived) | real links found in legit mail | URL lane, legit (0) | 24,091 links → 4,189 |

**Data-quality findings**

- **Broken e-mail rows.** Excel split multi-line e-mail bodies into extra rows (hard_ham: 16,317 rows but only 245 real e-mails). A row counts only if it has a sender address in `From` and a body or subject.
- **Mojibake.** Text such as `PayPalÂ®` and the Hindi column was repaired before the Tamil-script check.
- **Overlap check.** 5,043 of the 5,572 English rows (90.5%) in the multilingual file also appear in `spam.csv`. It is a machine-translated copy, so it is excluded from training and evaluation to prevent leakage.
- **No Tamil script** (U+0B80–U+0BFF) was found in any file, so `tamil_data_found = false`.
- **The e-mail side has both classes** (legit 2,425 / phishing 1,605 after de-duplication).
- **URL confound.** The legit URLs are bare domains (`google.com`), while 44% of the phishing URLs use `https`. A model would learn "https ⇒ phishing". So `uses_https` is shown only as rule evidence ("No HTTPS") and is **not** a model input, and `url_length` excludes the scheme. Real links from the ham e-mails were added as legit URLs.
- **Capping.** Each source is capped at 60,000 rows with stratified sampling (30,000 if RAM < 6 GB). A class below 5% of a source is kept whole.

---

## 3. Architecture

```
                         ┌────────────────────────── Next.js 16 frontend (port 3000) ──────────────────────────┐
  user ── paste text ──▶ │  /  landing   /analyze   /history (localStorage only)   /metrics                    │
                         │  i18n (en/ta) · TanStack Query · Cytoscape graph · Recharts · PDF · Obsidian export  │
                         └───────────────┬────────────────────────────────────────────────────────────────────┘
                                         │ POST /api/analyze  {text, type}
                                         ▼
┌──────────────────────────── FastAPI backend (port 8000) – in-memory, rate-limited 30/min/IP ────────────────────────────┐
│  auto-detect: whole input is a URL? ──yes──▶ URL lane                                                                  │
│                 │ no                                                                                                    │
│                 ▼                                                                                                       │
│  Message lane: TF-IDF word(1,2)+char_wb(2,5) → LogisticRegression ──▶ message_prob (+ Tamil rule blend if limited)     │
│  URL lane (every URL found): extract_url_features → RandomForest  ──▶ url_prob per link                                │
│  Evidence: top TF-IDF×coef terms · EN rules · 40+ TA rules · URL checks                                                │
│  Verdict: probability = max(message_prob, max url_prob)   ≥0.7 scam · 0.4–0.7 suspicious · <0.4 safe                  │
│  i18n_text.py templates → every text as *_en / *_ta      graph.py → nodes/edges     obsidian.py → .zip of notes        │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
        ▲ joblib models + metrics.json
┌───────┴──────── ml/ (offline) ────────┐
│ inspect_data → load_data → train      │   Kaggle / Colab: notebooks/retrain_kaggle.ipynb
│ anonymize → validate_custom →         │
│ evaluate_real (no training)           │
└───────────────────────────────────────┘
```

---

## 4. Tech stack

| Layer | Technology |
|---|---|
| ML | scikit-learn 1.9.1 (TF-IDF, LogisticRegression, MultinomialNB, RandomForest), pandas 3, numpy, joblib, openpyxl |
| API | FastAPI, Pydantic v2, Uvicorn, slowapi (rate limit), pytest + httpx |
| Frontend | Next.js 16 (App Router) + TypeScript, Tailwind CSS 4, shadcn/ui (Radix), lucide-react |
| UI libs | Cytoscape.js (threat graph), Recharts, framer-motion, sonner, next-themes, TanStack Query, react-hook-form + zod |
| Fonts | Geist (Latin), Noto Sans Tamil (Tamil) |
| Export | html-to-image + jsPDF (PDF with correctly shaped Tamil), Markdown zip for Obsidian |

---

## 5. Real metrics (held-out 20% test split, `random_state=42`)

Model version `sentrix-2026.10.18-e5ccce`, trained with scikit-learn 1.9.1, `data_source = kaggle`.

| Model | Slice | Accuracy | Precision | Recall | F1 | Confusion [[TN,FP],[FN,TP]] |
|---|---|---|---|---|---|---|
| **A: TF-IDF word+char + LR** (primary) | overall | 0.991 | 0.993 | 0.971 | **0.982** | [[1382, 3], [13, 433]] |
| | SMS | 0.985 | 0.974 | 0.904 | 0.938 | [[897, 3], [12, 113]] |
| | e-mail | 0.999 | 1.000 | 0.997 | 0.998 | [[485, 0], [1, 320]] |
| B: TF-IDF word + MultinomialNB | overall | 0.966 | 0.997 | 0.861 | 0.924 | [[1384, 1], [62, 384]] |
| | SMS | 0.950 | 0.987 | 0.600 | 0.746 | [[899, 1], [50, 75]] |
| | e-mail | 0.985 | 1.000 | 0.963 | 0.981 | [[485, 0], [12, 309]] |
| URL: StandardScaler + LR | URL | 0.732 | 0.987 | 0.719 | 0.832 | legit recall 0.889 |
| **URL: RandomForest** (selected) | URL | 0.930 | 0.996 | 0.927 | **0.961** | legit recall 0.956 |
| URL RF, domain-disjoint split (stricter) | URL | 0.834 | 0.987 | 0.828 | 0.900 | legit recall 0.894 |

The near-perfect e-mail score is partly an artefact: the legit mail (SpamAssassin, 2002) and the phishing mail come from different
sources and eras, so the model can pick up on style differences. Expect lower scores on modern e-mail.

---

## 6. Obsidian export

1. On `/analyze`, click **Export to Obsidian** (it is exported in the language currently selected).
2. Unzip the file into your vault. Every note lands in a `SENTRIX/` folder:
   `Message-<id>`, `URL-<hash>`, `Domain-<domain>`, `Evidence-<kind>`, `Assessment-<id>`, `Report-<id>`.
3. Open **Graph view**. The `[[wikilinks]]` are exactly the graph edges.
4. Colour the nodes: Graph view → *Groups* → add `tag:#sentrix/message`, `tag:#sentrix/url`, `tag:#sentrix/domain`,
   `tag:#sentrix/evidence`, `tag:#sentrix/assessment`, `tag:#sentrix/report`, each with its own colour.
5. Domain and Evidence notes have stable names, so repeated exports into the same vault **merge**. For example, two scams on the same
   domain link to one `Domain-…` node. Notes contain masked text only, and every note goes through the masker again.

---

## 7. Retraining on Kaggle / Colab

1. Upload `sentrix/backend` (without `.venv`) as a Kaggle dataset, and add the six data files.
2. Open `notebooks/retrain_kaggle.ipynb` and run all cells. It installs the **pinned** requirements and runs
   `train.py --data-dir /kaggle/input --out-dir /kaggle/working/models`. It then prints the metrics and creates `sentrix_models.zip`.
3. Download the zip, replace the contents of `backend/models/`, and restart uvicorn.
   The API prints the model version at startup and **warns if the scikit-learn version differs** from the training one.
   Keep them equal.

---

## 8. Collecting your own data (Tamil and real-world messages)

1. **Consent.** Only collect messages that people agree to share. Never collect OTPs or passwords that are still valid.
2. **Anonymize.** Run `python ml\anonymize.py --in raw.csv`. This masks phones, e-mails, OTP/account digit runs and @handles, writes the result to
   `data\custom\raw_anon.csv`, and prints how many items were masked.
3. **Label.** Each file needs the columns `text,label,language,source` (label 1 = scam, 0 = legit; language `english` or `tamil`).
4. **Validate.** Run `python ml\validate_custom.py`. It checks the columns and labels, removes duplicates, prints counts, and warns about a
   language that has only one class or fewer than 100 rows.
5. **Evaluate first, without training.** Run `python ml\evaluate_real.py --file labelled.csv`. It prints precision, recall, F1 and the
   confusion matrix overall and per language, plus the 10 most confident mistakes, and saves `models\real_eval.json`. That file is then shown on `/metrics` as *Real-world test*.
6. **Evaluate one Indian language (translate-then-analyse).** `python ml/evaluate_language.py --lang hi --file labelled_hi.csv`
   (columns `text,label`; `--lang` is one of `ta kn hi ml te`). Every row goes through the live pipeline – script detection,
   IndicTrans2 translation, English text model, URL model – and precision / recall / F1 / confusion matrix are merged into
   `models/language_eval.json`. The *Language support* table on `/metrics` switches that language from
   "Via translation — not yet evaluated" to the measured result. Rows in another script are skipped and counted.
   `--compare-file` takes the English originals of the same rows and scores them without translation as a baseline.

   The first evaluation is Hindi, built reproducibly with `python ml/make_language_testset.py` from the Kaggle
   *Multilingual Spam Data* file: rows whose English original is in the training split are dropped (4,033), so are
   near-duplicates of training messages (char TF-IDF cosine ≥ 0.8; 357) and rows whose Hindi is not mainly Devanagari (18),
   leaving 1,164 messages. Caveat: that Hindi is itself a machine translation of 2012-era UK SMS, so the result measures
   Hindi → English round-trip robustness, not real Indian Hindi messages.
7. **Retrain.** Run `python ml\train.py`. Every CSV in `data\custom\` is included automatically, a held-out test slice of it is always kept, and
   metrics are reported per language. When Tamil rows are present, `tamil_data_found` becomes `true` and the Tamil limited mode switches off.

---

## 9. Implemented vs future scope

**Implemented:**
- the text model (LR, with an NB baseline) and the URL model (RF/LR);
- English rules and 60+ Tamil rule words;
- explainable top terms;
- an evidence-only threat graph;
- the bilingual UI and every generated text in both languages;
- PDF and Obsidian export;
- browser-only history;
- the metrics dashboard;
- rate limiting, masking and an in-memory-only API;
- the anonymize / validate / evaluate_real / Kaggle retraining pipeline;
- 12 API tests.

**Future scope:**
- file upload (`.eml`, screenshots with OCR);
- a model trained on real Tamil data (collect it with Section 8);
- calibrated probabilities;
- a modern legit-URL corpus;
- deployment (Docker, plus a hosted API with HTTPS).

---

## 10. Honest limitations

- **Probabilities are not guarantees.** They are model scores on Kaggle-style data, not a verdict on the real world.
- **The data is mostly English and dated.** The SMS data is from around 2012 and the legit e-mails from 2002. Modern scam formats (UPI, WhatsApp, Indian bank KYC) are under-represented.
- **Tamil detection is limited** until Tamil data is added. There is no Tamil training data, so Tamil messages get the English model plus
  Tamil keyword rules (60% rules / 40% model), and the response is marked `tamil_limited`.
- **The URL model has few legit examples.** It has 820 bare domains plus links from old e-mails, so ordinary long legit URLs (e.g. a GitHub
  repository page) can score as *Suspicious*. The domain-disjoint F1 (0.90) is the more realistic figure.
- **Each rule word is matched literally.** Rules explain a score but can also fire on harmless text ("today", "free").
