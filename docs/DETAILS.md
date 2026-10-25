> Detailed design notes, metric tables and the history of each phase. Some of the early text (for example "English and Tamil" and the
> Windows steps in section 1) is older than the current app: it now covers six languages, and the top-level [README](../README.md) is the
> up-to-date overview.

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
python -m pytest                 # 108 tests (translation tests use a fake translator; OCR tests skip if tesseract is missing)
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

### Optional: reading files and screenshots (OCR)

`/analyze` has **File** and **Screenshot** tabs: `.txt`, `.eml` (subject + body), `.pdf` (text layer; pages without one are
read with OCR) and PNG / JPG / WebP screenshots (drag and drop, file picker, or **Ctrl+V** to paste an image). The text that
was read is shown in an editable box – *check and correct it before analysis* – and then goes through the normal pipeline.
Text, e-mail and text-PDF files work without OCR; images and scanned PDFs need Tesseract:

```bash
sudo apt install tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd tesseract-ocr-hin tesseract-ocr-kan \
                 tesseract-ocr-mal tesseract-ocr-tam tesseract-ocr-tel     # WSL / Ubuntu
```

`GET /api/health` reports `ocr_available` and the installed `ocr_langs`. `POST /api/extract` takes the file as the **raw request
body** (`X-Filename` header, `?ui_lang=` query) and returns `text, source_type, ocr_confidence, detected_language, sender,
removed, warnings`. Limits: 5 MB, one file at a time, 10 requests/minute, at most 2 files read at once.

How a screenshot is read: grayscale → invert dark mode → auto-contrast → shrink huge / enlarge small images → Tesseract
orientation detection (rotated photos are turned upright) → the text is read with English, your interface language + English,
and the script Tesseract detected + English, and the pack with the best character-weighted confidence wins (English unless
another pack is clearly better). Phone UI is removed only as whole lines at the very top and bottom (status bar, time stamps,
Reply / Forward / Delete …), the removed lines are listed, and a DLT header such as `AX-HDFCBK` in the header line pre-fills the
Sender field (never over something you typed). Confidence below 70 shows "Text may be misread".

**Privacy.** The upload is processed **in memory only**: it is read from the request body into RAM, handed to the `tesseract`
binary through stdin / stdout (no temp files – `pytesseract` is deliberately not used because it writes every image to the temp
folder) and discarded. Starlette's multipart parser would spool uploads over 1 MB to a temp file, which is why the file is sent as
the raw body. The extracted text is returned raw to your browser so you can fix OCR mistakes; everything that is stored or
exported (History, report, PDF, Obsidian, feedback) uses the masked text, exactly as for pasted messages. OCR never touches the
translator – there is one shared translator instance in the API process.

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
│  Verdict: combined score = message_prob + fixed adjustments (§5b)   ≥0.7 scam · 0.4–0.7 suspicious · <0.4 safe     │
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

Model version `sentrix-2026.10.24-da4089`, trained with scikit-learn 1.9.1, `data_source = kaggle`.
Training rows: 11,353 = the original training split + 4,029 translate-train rows
(`hi_train_en.csv`, Hindi rows of the *training* split translated to English, see §8b). The test split is the same
1,831 English messages as before, so the numbers are comparable with the previous model
(`sentrix-2026.10.18-e5ccce`, kept in git history and in `backend/models_backup/`). These are **model-only** numbers; the full pipeline
(text model + link model + rules + combined score) is measured separately in §5b.

| Model | Slice | Accuracy | Precision | Recall | F1 | Confusion [[TN,FP],[FN,TP]] |
|---|---|---|---|---|---|---|
| **A: TF-IDF word+char + LR** (primary) | overall | 0.992 | 0.987 | 0.980 | **0.983** | [[1379, 6], [9, 437]] |
|  | sms | 0.989 | 0.975 | 0.936 | 0.955 | [[897, 3], [8, 117]] |
|  | e-mail | 0.995 | 0.991 | 0.997 | 0.994 | [[482, 3], [1, 320]] |
| B: TF-IDF word + MultinomialNB | overall | 0.966 | 1.000 | 0.861 | 0.925 | [[1385, 0], [62, 384]] |
|  | sms | 0.953 | 1.000 | 0.616 | 0.762 | [[900, 0], [48, 77]] |
|  | e-mail | 0.983 | 1.000 | 0.956 | 0.978 | [[485, 0], [14, 307]] |
| URL: StandardScaler + LR | URL | 0.732 | 0.987 | 0.719 | 0.832 | legit recall 0.889 |
| **URL: RandomForest** (selected) | URL | 0.930 | 0.996 | 0.927 | **0.961** | legit recall 0.956 |
| URL RF, domain-disjoint split (stricter) | URL | 0.834 | 0.987 | 0.828 | 0.900 | legit recall 0.894 |

The near-perfect e-mail score is partly an artefact: the legit mail (SpamAssassin, 2002) and the phishing mail come from different
sources and eras, so the model can pick up on style differences. Expect lower scores on modern e-mail.

---

## 5b. How the score is combined, and the Phase 3B before/after

Until Phase 3B the final probability was `max(message probability, highest link probability)`, so one risky-looking link
decided the verdict and a safe official link could never lower it. Now the score starts from the **message probability**
(for a URL-only input: the link model's) and adds fixed, documented adjustments in percentage points, then is clipped to
0–100 (`backend/app/scoring.py`; the result card shows the breakdown line by line):

| Adjustment | Points |
|---|---|
| Riskiest link that is **not** on an official domain, only above 50% | up to +40 (linear from 50% to 100%) |
| A brand is named and every link is on that brand's official domain | -25 |
| A brand is named but a link goes elsewhere (incl. look-alikes such as `jio.com.verify-now.xyz`) | +30 |
| Sender is an Indian DLT business header (e.g. `AX-HDFCBK`) | -10 |
| Sender is a personal mobile number claiming to be a bank / telecom / government | +20 |
| A link is on the shortener list (`backend/data/shorteners.json`): its URL-model score is ignored and the total is at least | 50 |
| …and the shortened link itself contains a suspicious word (`kyc`, `login` …) | +25 |
| A bank / telecom / government / brand is claimed and the message links to a `wa.me` WhatsApp number | +25 |

Verdict thresholds are unchanged (≥70% likely scam, 40–70% suspicious, <40% likely safe); the weights were fixed
before measuring and were not changed after seeing results.

**Full-pipeline results** (text model + link model + rules + final score, threshold 0.5, `models/pipeline_eval.json`):

| Test set | Stage | Precision | Recall | F1 | False positives | Missed scams |
|---|---|---|---|---|---|---|
| English test split (n = 1,831) | Before: `max(message, link)`, old model | 0.973 | 0.971 | 0.972 | 12 | 13 |
|  (n = 1,831) | Combined score, old model | 0.991 | 0.971 | 0.981 | 4 | 13 |
|  (n = 1,831) | Combined score + translate-train model | 0.984 | 0.980 | 0.982 | 7 | 9 |
| Hindi test (via translation) (n = 1,164) | Before: `max(message, link)`, old model | 0.943 | 0.431 | 0.592 | 3 | 66 |
|  (n = 1,164) | Combined score, old model | 0.941 | 0.414 | 0.575 | 3 | 68 |
|  (n = 1,164) | Combined score + translate-train model | 0.975 | 0.681 | 0.802 | 2 | 37 |

* The combined score removed 8 of 12 English false positives without losing recall (most were genuine e-mails whose
  links the URL model over-scored). On Hindi it cost 2 scams whose links the dataset's machine translation had mangled.
* Translate-train (§8b) raised Hindi recall from 0.414 to 0.681. **Caveat:** the Hindi test set and the translate-train
  rows come from the same machine-translated Kaggle file (2012-era UK SMS), so part of this gain may not carry over to
  real Indian Hindi messages. The English test split gained recall (13 → 9 missed) and lost a little precision (4 → 7
  false positives).
* The Indian false-positive test (§8c) shows "0 rows" until genuine messages are added.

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
   **Translation cache.** The evaluation scripts keep every translation in `backend/data/eval/translation_cache.jsonl`
   (git-ignored; it holds hashes and the English output, never the source text) and only send texts without a cached
   translation to the model. The key includes the translator's *fingerprint* – model name and Hugging Face revision,
   generation settings, sentence splitting, language tags and library versions – so a changed model or setting is
   never served stale results (`--no-translation-cache` forces a fresh run). Batch size is not part of the key.
   For the Indian false-positive test (`--set indian_ham`) the result file stores counts only, never the message text.
7. **Retrain.** Run `python ml\train.py`. Every CSV in `data\custom\` is included automatically, a held-out test slice of it is always kept, and
   metrics are reported per language. When Tamil rows are present, `tamil_data_found` becomes `true` and the Tamil limited mode switches off.

---

### 8b. Translate-train (Hindi rows of the training split, translated on a Colab GPU)

1. `python ml/make_language_testset.py` writes `data/translate_train/hi_train_input.csv`: the Hindi rows of the Kaggle
   *Multilingual Spam Data* whose English original is in the **training** split (4,033), minus 4 whose Hindi text is
   identical to a Hindi **test** message (the dataset's own translation maps different English texts to the same short
   Hindi string) – 4,029 rows. The script stops if any test row, test English original or test Hindi text would get in.
2. Run `notebooks/translate_train_colab.ipynb` on a Colab GPU (HF token from Colab Secrets `HF_TOKEN`; progress saved to
   Google Drive, resumable). It uses exactly the settings of `app/translator.py` and returns `hi_train_en.csv`.
   On a T4, use `GPU_BATCH = 8` with `PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True` (batch 32 ran out of memory).
3. Put the file in `backend/data/translate_train/` and retrain:
   `python ml/train.py --extra-train data/translate_train/hi_train_en.csv`. The rows are appended **after** the
   train/test split (rows equal to a test text are dropped), so the English test split stays identical.
   Back up `models/` first (`models_backup/<version>/`) to keep the "before" numbers reproducible.

### 8c. Brand–domain checks, Sender field, feedback and the Indian false-positive test

* **Official domains** – `backend/data/official_domains.json` (local, editable; falls back to
  `app/official_domains.default.json`). Registered domains are compared with the public suffix list (tldextract,
  bundled offline snapshot, plus RBI's newer `bank.in` / `fin.in` zones), so `jio.com.verify-now.xyz` is
  `verify-now.xyz`, not Jio. Every domain was checked on 2026-10-24 (HTTPS, homepage names the brand); DTDC could not be
  verified and is listed under `not_verified`.
* **Sender (optional)** – an Indian DLT header (`AX-HDFCBK`, `JM-JIOINF-S`) is legitimacy evidence; a personal mobile
  number claiming to be a bank / telecom operator / government office is scam evidence; empty has no effect.
  Sender names can be faked – this is evidence, not proof.
* **"Wrong result? Report it"** – after the user ticks a consent box, `POST /api/feedback` appends the masked text (masked
  again on the server), the predicted verdict and the user's correction to `backend/data/feedback/feedback.jsonl`
  (git-ignored). Nothing is retrained automatically.
* **Indian false-positive test** – add real, masked, genuine Indian messages to `backend/data/indian_ham_test.csv`
  (`text,label,source,notes`, label 0; see `data/INDIAN_HAM_README.txt`; never invented rows), then run
  `python ml/evaluate_pipeline.py --set indian_ham --all-stages`. `/metrics` shows the false-positive rate before and
  after with the row count, and flags a file under 50 rows as too small to be reliable.

### 8d. Shortened links, WhatsApp links and copied web pages (Fix A / Fix B, 2026-10-25)

* **Shortened links** – in the URL training data 1,165 shortener links are phishing and only 18 are legitimate
  (`bit.ly` appears 818 times, all phishing), so the model learned "shortener = phishing" from how the data was
  collected and cannot judge a hidden destination. Links on the editable list are therefore shown as "real destination
  hidden", their model score is ignored, and a shortener alone gives *Suspicious* (50%). A suspicious word in the link,
  message red flags or a brand mismatch can still reach *Likely scam*. Nothing is fetched or expanded. No message in the
  English or Hindi test sets contains a shortener link, so the reported metrics do not change; the rule is checked by
  unit tests only. Brand-owned short links (`amzn.to`, `youtu.be`) are not shorteners: they are on the official-domain list.
* **`wa.me`** – evidence "Opens a WhatsApp chat with a number"; a red flag (+25) when the message claims to be a
  bank / telecom / government office / known brand and asks you to message that number.
* **Copied web / shopping pages** – text that is page furniture ("Add to cart", "Sold by", ratings, tab bars) is not a
  message. `backend/app/pagedetect.py` (cues in `backend/data/page_cues.json`) needs at least 3 distinct cue kinds and a
  weight of 6, and never flags text that asks for credentials or threatens. It flagged 0 of 9,155 training messages,
  1,831 English test messages, 1,164 Hindi test messages and 1 Indian genuine message (closest: 2 kinds). On 5 real
  phone screenshots (Amazon ×2, Flipkart, Meesho, Myntra; `backend/data/real_pages/`, git-ignored) it detects the 2
  Amazon ones; the cues were added after looking at these 5, so this is not an independent test. The other 3 fail
  because OCR reads too little of them (white text on coloured buttons, product photos).
  The API returns `page_detected` and skips the message verdict unless `as_message` is sent.

### 8e. Shopping Scam Check (Phase 6 — prototype, rule-based, not yet evaluated)

For people who see an ad (Instagram, Facebook, WhatsApp, unknown sites) selling something far below its real price.
`POST /api/shopping-check` (`backend/app/shopping.py`) takes the offer text (OCR of a screenshot, pasted ad) and an
optional shop link, and adds fixed points that were set before testing:

| Check | Points |
|---|---|
| Well-known brand / listed product at < 10% of its reference price: impossible, *Likely fake offer* on its own (total at least 60) | +60 |
| Well-known brand / listed product at < 30% of its genuine low price | +45 |
| Brand + category statistics (6B): < 50% of the genuine low (10th-percentile) price | +45 |
| …and < 35% of it: **Likely fake offer** on its own (total at least 60) — deliberate design change, 2026-10-25 | floor 60 |
| … at 30–60% | +25 |
| UPI only, pay in advance, no Cash on Delivery | +15 each (max 30) |
| Pay to a personal number or UPI ID | +20 |
| "DM / WhatsApp to order", `wa.me` link | +15 |
| Impossible brand price together with any payment red flag | +15 |
| Urgency ("only 2 left", "today only") | +10 |
| Shop link: URL model above 50%, look-alike brand domain, shortener, no HTTPS | up to +25 |
| Every link on a verified official marketplace / brand domain | −30 |
| Marketplace app visible in the screenshot, no link (screenshots can be faked) | −15 |

≥ 60 *Likely fake offer*, 30–59 *Be careful*, < 30 *No obvious red flags*. Big "% off", countdown timers and cheap
lesser-known or house brands count **0** on their own: all are normal on Indian marketplaces.

* **Reference prices** – `backend/data/reference_prices.json` (editable; default in `app/`): 14 products plus an "any
  iPhone" fallback, each the lowest new-unit price on the brand's own Indian store (Apple, Samsung) with source and
  "checked on" date (2026-10-25). Branded shoes, clothing and appliances could not be verified without scraping and are
  left out; the categories only recognise what is sold. A second source, `data/brand_price_stats.json` (Phase 6B),
  is read automatically when present.
* **Brand price statistics (Phase 6B)** – `python ml/build_price_stats.py` turns three public Kaggle datasets (download
  them into `backend/data/kaggle_prices/`, git-ignored) into `data/brand_price_stats.json` (copy shipped as
  `app/brand_price_stats.default.json`; aggregates only): for each (well-known brand, category) with ≥ 30 listings the
  count, median and 10th percentile of selling prices ("genuine low"). Myntra Products Dataset (CC0, May 2023: shoes,
  slides, clothing, bags, watches, sunglasses, perfume), Amazon India Products 2023 (ODC-By: laptops, TVs, home and
  kitchen appliances only, because its titles are machine-translated to Hindi and full of third-party accessories named
  after the brand), Flipkart Shoes Dataset (MIT, 2025: newer cross-check, currently under 30 rows per brand). Rows
  whose 10th percentile is under 15% of the median are dropped as contaminated. 78 rows (e.g. Puma shoes ₹2,199, Nike
  shoes ₹2,197, Puma slides ₹499). An offer under half of the genuine low is flagged (+45), under 10% is impossible
  (+60, at least *Likely fake offer*); hand-verified products take priority. Prices are from 2023, so the floors are
  cautious. `notebooks/price_stats.ipynb` shows the build with price-distribution charts per brand.
* **Design change (2026-10-25, author's decision, fixed before measuring):** the author's main use case is a branded
  item (Puma, Nike …) shown at a fraction of its price. A well-known brand item under 35% of its genuine low (10th
  percentile of real sale prices) is now *Likely fake offer* even without payment red flags (Puma shoes ₹549 vs
  ₹2,199); 35–50% stays *Be careful*. The 5 genuine screenshots in `data/shopping_test/genuine/` are unchanged
  (*No obvious red flags*). The result adds "It may be a fake product or a fake offer." The "Call 1930 /
  cybercrime.gov.in" help line is shown only on *Likely scam* / *Likely fake offer* results.
* **Prices from OCR** – ₹ is often read as F, £, €, $, * or a leading 2 ("₹299" → "2299"); with an MRP and "% off" the
  consistent pair wins, otherwise the price is reported unclear and not compared.
* **OCR** – a second pass on an inverted, high-contrast copy reads white text on coloured buttons.
* **Evaluation** – put REAL labelled screenshots in `backend/data/shopping_test/{fake,genuine}/` (git-ignored) and run
  `python ml/evaluate_shopping.py`. Precision/recall appear once each class has 30 files; `/metrics` shows the counts
  until then. Started with 5 genuine screenshots (all *No obvious red flags*), which the author saw before fixing the
  weights, so they are not an independent test. Results are warnings, never proof; nothing is stored.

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
- file and screenshot reading (.txt, .eml, .pdf, PNG/JPG/WebP) with in-memory OCR, sender pre-fill and a review step;
- 108 backend tests (API, translation, brand/sender/score, feedback, OCR/extraction, evaluation scripts).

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
- **File and screenshot reading has limits.** Not supported: `.docx`, HEIC photos, GIF/BMP/TIFF, and taking the sender from an
  e-mail's `From` header. OCR can misread single characters inside mixed-script text (for example `r` read as `t` in a link inside
  a Kannada line, or `X` read as a Kannada zero), so the review box is a required step, not decoration. Phone-UI clean-up and
  sender detection target English-language Android/iOS screens and DLT headers; other interfaces are cleaned only partly (the
  removed lines are always shown). A photo of a screen is read less reliably than a real screenshot. Scanned PDFs read at most
  5 pages and 30 pages of text layer. The OCR language packs for Kannada, Hindi, Tamil, Malayalam and Telugu are Tesseract's
  general models, not tuned for SMS fonts.
