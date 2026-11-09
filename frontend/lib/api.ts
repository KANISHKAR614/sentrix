// The backend address comes only from NEXT_PUBLIC_API_URL (inlined at build time: set it in Vercel, or in .env.local /
// start.sh for local development). Without it every API call fails with the normal "cannot reach the API" error.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");

export type Verdict = "scam" | "suspicious" | "safe";
export type NodeType = "message" | "url" | "domain" | "evidence" | "assessment" | "report";

export interface Evidence {
  id: string;
  kind: string;
  label_en: string;
  label_ta: string;
  detail_en: string;
  detail_ta: string;
  source: string;
  terms: string[];
}

export interface UrlResult {
  id: string;
  url: string;
  domain: string;
  probability: number;
  features: Record<string, number>;
  shortener?: boolean;
  chat_link?: boolean;
  evidence: Evidence[];
}

export interface GraphNode {
  id: string;
  type: NodeType;
  label_en: string;
  label_ta: string;
  detail_en: string;
  detail_ta: string;
  probability?: number | null;
}

export interface GraphEdge {
  source: string;
  target: string;
  label_en: string;
  label_ta: string;
}

export interface AnalyzeResult {
  id: string;
  created_at: string;
  input_type: "message" | "url";
  language: "english" | "tamil" | "mixed" | "kannada" | "hindi" | "malayalam" | "telugu";
  verdict: Verdict;
  verdict_en: string;
  verdict_ta: string;
  explanation_en: string;
  explanation_ta: string;
  probability: number;
  probability_rule_en: string;
  probability_rule_ta: string;
  tamil_limited: boolean;
  tamil_notice_en?: string | null;
  tamil_notice_ta?: string | null;
  message: {
    probability: number | null;
    model_probability: number | null;
    rule_probability: number | null;
    top_terms: { term: string; weight: number }[];
  };
  urls: UrlResult[];
  evidence: Evidence[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  report: { summary_en: string; summary_ta: string; masked_text: string };
  data_source: string;
  model_version: string;
  disclaimer_en: string;
  disclaimer_ta: string;
  // translate-then-analyse (absent on results saved before it existed)
  detected_language?: "en" | "ta" | "kn" | "hi" | "ml" | "te";
  translated?: boolean;
  original_text?: string;
  translation?: string | null;
  translator?: string | null;
  // Phase 3B (absent on results saved before it existed)
  score_breakdown?: ScoreBreakdown | null;
  sender_type?: "dlt" | "mobile" | "other" | null;
  brands?: string[];
  // Fix A: the text looks like a copied web / shopping page
  page_detected?: { kind: "shopping_page"; score: number; cues: string[]; message_analyzed: boolean } | null;
}

export interface ScoreAdjustment {
  kind: "url_risk" | "official_link" | "brand_mismatch" | "sender_dlt" | "sender_mobile"
    | "shortener_floor" | "shortener_word" | "whatsapp_claim";
  points: number;
  params: Record<string, string>;
}

export interface ScoreBreakdown {
  rule: "combined";
  base: number;
  base_source: "message" | "url" | "shortener";
  adjustments: ScoreAdjustment[];
  final: number;
  clipped: boolean;
}

export interface ApiErrorBody {
  error_code: string;
  message_en: string;
  message_ta: string;
  params?: Record<string, string>;
}

export class ApiError extends Error {
  constructor(public body: ApiErrorBody, public status: number) {
    super(body.message_en);
  }
}

export class NetworkError extends Error {}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  if (!API_URL) {
    console.error("SENTRIX: NEXT_PUBLIC_API_URL is not set, so the API cannot be reached.");
    throw new NetworkError("network");
  }
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    });
  } catch {
    throw new NetworkError("network");
  }
  if (!res.ok) {
    let body: ApiErrorBody;
    try {
      body = await res.json();
    } catch {
      body = { error_code: "INTERNAL", message_en: res.statusText, message_ta: res.statusText };
    }
    throw new ApiError(body, res.status);
  }
  return res;
}

export async function analyze(text: string, type: "auto" | "message" | "url", sender?: string, asMessage = false): Promise<AnalyzeResult> {
  const res = await request("/api/analyze", {
    method: "POST",
    body: JSON.stringify({ text, type, sender: sender?.trim() || null, as_message: asMessage }),
  });
  return res.json();
}

export type ExtractWarning =
  | "LOW_CONFIDENCE" | "TRUNCATED" | "PDF_PAGE_LIMIT" | "ROTATION_FIXED" | "OCR_LANG_PACK_MISSING" | "OCR_UNAVAILABLE";

export interface ExtractResult {
  text: string;
  source_type: "txt" | "eml" | "pdf" | "image";
  ocr_used: boolean;
  ocr_confidence: number | null;
  low_confidence: boolean;
  ocr_lang: string | null;
  detected_language: "en" | "ta" | "kn" | "hi" | "ml" | "te";
  sender: string | null;
  sender_type: "dlt" | "mobile" | "other" | null;
  removed: string[];
  pages: number | null;
  truncated: boolean;
  warnings: ExtractWarning[];
}

export const MAX_UPLOAD_MB = 5;

/** Send a file to /api/extract as the raw request body (read in memory on the server, never saved). */
export async function extractFile(file: File, uiLang: string): Promise<ExtractResult> {
  const res = await request(`/api/extract?ui_lang=${encodeURIComponent(uiLang)}`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(file.name) },
  });
  return res.json();
}

export async function sendFeedback(r: AnalyzeResult, correction: Verdict): Promise<void> {
  await request("/api/feedback", {
    method: "POST",
    body: JSON.stringify({
      consent: true,
      result_id: r.id,
      masked_text: r.report.masked_text,
      predicted_verdict: r.verdict,
      predicted_probability: r.probability,
      correction,
      detected_language: r.detected_language ?? null,
      model_version: r.model_version,
    }),
  });
}

export async function exportObsidian(result: AnalyzeResult, language: "en" | "ta"): Promise<{ blob: Blob; filename: string }> {
  const res = await request("/api/export/obsidian", { method: "POST", body: JSON.stringify({ result, language }) });
  const cd = res.headers.get("Content-Disposition") || "";
  const filename = /filename="([^"]+)"/.exec(cd)?.[1] || `sentrix-${result.id}.zip`;
  return { blob: await res.blob(), filename };
}

/* ---------- metrics ---------- */
export interface Scores {
  n: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  balanced_accuracy?: number | null;
  legit_recall?: number;
  confusion_matrix: number[][];
}
export interface TextModelMetrics {
  overall: Scores;
  sms?: Scores;
  email?: Scores;
  custom?: Scores;
  per_language?: Record<string, Scores>;
  train_seconds: number;
  description: string;
}
export interface FileRole {
  file: string;
  role: string;
  rows_raw?: number;
  rows_used?: number;
  rows_valid_email?: number;
  note?: string;
  used_for_training?: boolean;
}
export interface Metrics {
  model_version: string;
  training_date: string;
  sklearn_version: string;
  data_source: string;
  tamil_data_found: boolean;
  files: Record<string, FileRole>;
  overlap?: { overlapping: number; total: number; ratio: number } | null;
  dataset: { text_rows: number; url_rows: number; text_test: number; url_test: number; text_by_channel: Record<string, number> };
  text: { primary: string; logistic_regression: TextModelMetrics; naive_bayes: TextModelMetrics };
  url: {
    selected: string;
    features: string[];
    logistic_regression: Scores;
    random_forest: Scores;
    domain_disjoint_check: Scores;
  };
  real_eval?: {
    file: string;
    evaluated_at: string;
    model_version: string;
    threshold: number;
    overall: Scores;
    per_language: Record<string, Scores>;
    top_mistakes: { text: string; label: number; probability: number; language: string }[];
  } | null;
  /** per-language translate-then-analyse results from ml/evaluate_language.py ({} when none) */
  language_eval?: Record<string, LanguageEval>;
  /** full-pipeline before/after measurements from ml/evaluate_pipeline.py ({} when none) */
  pipeline_eval?: Record<string, { file: string; stages: Record<string, PipelineStage> }>;
  shopping_eval?: ShoppingEval | null;
  scoring?: { rule: string; weights: Record<string, number> };
}

export interface LanguageEval {
  lang: string;
  file: string;
  source: string;
  caveat: string;
  caveat_id?: string;
  source_id?: string;
  dataset_build: Record<string, unknown>;
  evaluated_at: string;
  model_version: string;
  translator: string | null;
  threshold: number;
  rows_in_file: number;
  rows_used: number;
  rows_skipped_other_script: number;
  label_counts: { legit: number; scam: number };
  metrics: Scores;
  english_baseline: { file: string; rows_used: number; metrics: Scores } | null;
}

export interface PipelineStage {
  rows_in_file: number;
  rows_used: number;
  label_counts: { legit: number; scam: number };
  metrics: Scores | Record<string, never>;
  fp_rate: number | null;
  scoring?: "max" | "combined";
  model_version: string;
  evaluated_at: string;
}

export interface Health {
  status: "ok" | "degraded";
  models_loaded: boolean;
  ocr_available?: boolean;
  ocr_langs?: string[];
  translator?: "disabled" | "loading" | "ready" | "failed";
  translator_model?: string | null;
  model_version?: string | null;
}

export async function getHealth(): Promise<Health> {
  const res = await request("/api/health");
  return res.json();
}

export async function getMetrics(): Promise<Metrics> {
  const res = await request("/api/metrics");
  return res.json();
}

// ---- Phase 6: Shopping Scam Check (prototype, rule-based, not yet evaluated)
export type ShoppingVerdict = "fake" | "careful" | "ok";

export interface ShoppingResult {
  verdict: ShoppingVerdict;
  score: number;
  main: "price_far_below" | "price_usual" | "price_below" | "payment" | "link" | "fake" | "careful" | "ok";
  product: string | null;
  brand: string | null;
  category: string | null;
  price: number | null;
  mrp: number | null;
  discount_pct: number | null;
  price_unclear: boolean;
  reference: { kind: "product" | "brand_stats"; label: string; genuine_low: number; source: string; checked_on: string } | null;
  ratio: number | null;
  marketplace: string | null;
  masked_text?: string;
  adjustments: { kind: string; points: number; params: Record<string, string> }[];
  info: { kind: string; params: Record<string, string> }[];
  prototype: boolean;
}

export interface ShoppingEval {
  n_fake: number;
  n_genuine: number;
  min_per_class: number;
  status: "ok" | "insufficient";
  checked_at: string;
  fake_only?: { precision: number; recall: number; f1: number };
  fake_or_careful?: { precision: number; recall: number; f1: number };
}

export async function shoppingCheck(text: string, url?: string): Promise<ShoppingResult> {
  const res = await request("/api/shopping-check", {
    method: "POST",
    body: JSON.stringify({ text, url: url?.trim() || null }),
  });
  return res.json();
}
