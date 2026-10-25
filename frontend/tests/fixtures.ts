import type { AnalyzeResult, ShoppingResult } from "@/lib/api";

// SYNTHETIC API responses for component tests (shapes match the backend schemas)
export const messageResult: AnalyzeResult = {
  id: "abcdefgh", created_at: "2026-10-25T10:00:00+00:00", input_type: "message", language: "english",
  verdict: "scam", verdict_en: "Likely scam", verdict_ta: "", explanation_en: "", explanation_ta: "",
  probability: 0.92, probability_rule_en: "", probability_rule_ta: "", tamil_limited: false,
  message: { probability: 0.9, model_probability: 0.9, rule_probability: null, top_terms: [] },
  urls: [], evidence: [], graph: { nodes: [], edges: [] },
  report: { summary_en: "", summary_ta: "", masked_text: "Your KYC expires today" },
  data_source: "kaggle", model_version: "test", disclaimer_en: "", disclaimer_ta: "",
  detected_language: "en", translated: false, original_text: "Your KYC expires today", translation: null,
  score_breakdown: { rule: "combined", base: 0.9, base_source: "message", adjustments: [], final: 0.92, clipped: false },
  sender_type: null, brands: [], page_detected: null,
};

export const shoppingResult = (over: Partial<ShoppingResult> = {}): ShoppingResult => ({
  verdict: "fake", score: 90, main: "price_far_below", product: "iPhone 17", brand: "Apple", category: "smartphone",
  price: 4999, mrp: null, discount_pct: null, price_unclear: false,
  reference: { kind: "product", label: "iPhone 17", genuine_low: 99900, source: "test", checked_on: "2026-10-25" },
  ratio: 0.05, marketplace: null, masked_text: "iPhone 17 only ₹4,999", adjustments: [], info: [], prototype: true, ...over,
});
