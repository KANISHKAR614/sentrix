// Plain-language layer: turns the existing evidence into short, everyday sentences ("talking to a 10-year-old").
// No new ML: every sentence comes from a fixed template in locales/*.json (keys simple_*), filled with the brand,
// website or one real word from the message. The technical details stay available under "Show technical details".
//
// Writing rules (checked by tests/simple.test.ts in every language): short everyday words, speak to "you", at most
// 3 reasons of at most 12 words (English), and never the words model, probability, TF-IDF, weight, domain, HTTPS,
// URL, OCR, feature, score, classifier or token.
import type { AnalyzeResult, Evidence, ShoppingResult } from "@/lib/api";
import type { TKey } from "@/lib/i18n";

export type RiskLevel = "very_high" | "high" | "medium" | "low";
export type Tone = "bad" | "good";
export interface SimpleReason {
  kind: string;
  key: TKey;
  vars: Record<string, string>;
  tone: Tone;
  /** graph node the evidence came from ("message" or a link's id) */
  source?: string;
}
export interface SimpleResult {
  /** big verdict sentence */
  headline: TKey;
  level: RiskLevel;
  reasons: SimpleReason[];
  actions: TKey[];
  /** "Already lost money …? Call 1930" — only on the strongest verdicts (Likely scam / Likely fake offer) */
  help: boolean;
}

export const MAX_REASONS = 3;

/** display only: the verdict thresholds (70% / 40%) are unchanged */
export function messageRisk(p: number): RiskLevel {
  return p >= 0.85 ? "very_high" : p >= 0.7 ? "high" : p >= 0.4 ? "medium" : "low";
}
export function shoppingRisk(score: number): RiskLevel {
  return score >= 80 ? "very_high" : score >= 60 ? "high" : score >= 30 ? "medium" : "low";
}

// message evidence kind -> plain reason, most telling first
const MESSAGE_REASONS: { kind: string; key: TKey; quote?: boolean; tone?: Tone }[] = [
  { kind: "brand_mismatch", key: "simple_r_brand_mismatch" },
  { kind: "whatsapp_claim", key: "simple_r_whatsapp_claim" },
  { kind: "sender_mobile", key: "simple_r_sender_mobile" },
  { kind: "credentials", key: "simple_r_credentials", quote: true },
  { kind: "threat", key: "simple_r_threat", quote: true },
  { kind: "delivery", key: "simple_r_delivery" },
  { kind: "job", key: "simple_r_job" },
  { kind: "money", key: "simple_r_money", quote: true },
  { kind: "urgency", key: "simple_r_urgency", quote: true },
  { kind: "url_hyphens", key: "simple_r_lookalike" },
  { kind: "url_ip", key: "simple_r_ip" },
  { kind: "url_shortener", key: "simple_r_shortener" },
  { kind: "url_model", key: "simple_r_link_danger" },
  { kind: "url_suspicious_word", key: "simple_r_link_words", quote: true },
  { kind: "url_suspicious_tld", key: "simple_r_strange_address" },
  { kind: "url_no_https", key: "simple_r_no_lock" },
  { kind: "whatsapp_chat", key: "simple_r_whatsapp_chat" },
  { kind: "phone", key: "simple_r_phone" },
  // the model's word list is never shown here (it holds words like "your", "now"): only this general sentence
  { kind: "model_terms", key: "simple_r_scam_like" },
];
const GOOD_REASONS: { kind: string; key: TKey }[] = [
  { kind: "official_link", key: "simple_g_official_link" },
  { kind: "sender_dlt", key: "simple_g_sender_dlt" },
];

/** one real word from the message, short enough for a short sentence */
function quoteOf(e: Evidence): string {
  const term = e.terms.find((x) => x && x.length <= 24 && x.split(/\s+/).length <= 3);
  return term ? `"${term}"` : "";
}

function namedVars(e: Evidence): Record<string, string> {
  switch (e.kind) {
    case "brand_mismatch":
      return { brand: e.terms[0] ?? "" };
    case "whatsapp_claim":
      return { who: e.terms[0] ?? "" };
    case "official_link":
      return { brand: e.terms[0] ?? "" };
    default:
      return {};
  }
}

type ScamType = "bank" | "parcel" | "job" | "prize" | "link" | "other";
function scamType(kinds: Set<string>): ScamType {
  if (["credentials", "threat", "brand_mismatch", "sender_mobile", "whatsapp_claim"].some((k) => kinds.has(k))) return "bank";
  if (kinds.has("delivery")) return "parcel";
  if (kinds.has("job")) return "job";
  if (kinds.has("money")) return "prize";
  if ([...kinds].some((k) => k.startsWith("url_") || k === "link")) return "link";
  return "other";
}
const ACTIONS: Record<ScamType, TKey[]> = {
  bank: ["simple_a_no_otp", "simple_a_call_bank"],
  parcel: ["simple_a_no_fee", "simple_a_official_app"],
  job: ["simple_a_no_pay_job", "simple_a_no_details"],
  prize: ["simple_a_no_pay_prize", "simple_a_no_details"],
  link: ["simple_a_no_click", "simple_a_type_site"],
  other: ["simple_a_no_reply", "simple_a_ask_someone"],
};

export function simpleMessage(r: AnalyzeResult, max = MAX_REASONS): SimpleResult {
  const kinds = new Set(r.evidence.map((e) => e.kind));
  const hasLink = r.urls.length > 0;
  const reasons: SimpleReason[] = [];
  const add = (kind: string, key: TKey, vars: Record<string, string>, tone: Tone, source?: string) => {
    if (reasons.length < max && !reasons.some((x) => x.key === key)) reasons.push({ kind, key, vars, tone, source });
  };
  if (r.verdict === "safe") {
    for (const g of GOOD_REASONS) {
      const e = r.evidence.find((x) => x.kind === g.kind);
      if (e) add(g.kind, g.key, namedVars(e), "good", e.source);
    }
    if (!reasons.length) add("none", "simple_g_none", {}, "good");
  } else {
    for (const m of MESSAGE_REASONS) {
      const e = r.evidence.find((x) => x.kind === m.kind);
      if (!e) continue;
      const q = m.quote ? quoteOf(e) : "";
      // the quoted variant ("… like "KYC"") only when a short real word is available
      const key = (q ? `${m.key}_q` : m.key) as TKey;
      add(m.kind, key, { ...namedVars(e), q }, "bad", e.source);
    }
    if (!reasons.length) add("none", "simple_r_scam_like", {}, "bad");
  }
  const headline: TKey =
    r.verdict === "scam" ? (hasLink ? "simple_h_scam_link" : "simple_h_scam") : r.verdict === "suspicious" ? "simple_h_suspicious" : "simple_h_safe";
  const actions: TKey[] = r.verdict === "safe" ? ["simple_a_stay_alert", "simple_a_no_otp"] : ACTIONS[scamType(kinds)];
  return { headline, level: messageRisk(r.probability), reasons, actions, help: r.verdict === "scam" };
}

// shopping adjustment kind -> plain reason
const SHOP_REASONS: Record<string, { key: TKey; tone: Tone }> = {
  price_impossible: { key: "simple_s_too_cheap", tone: "bad" },
  price_far_below: { key: "simple_s_too_cheap", tone: "bad" },
  price_far_below_usual: { key: "simple_s_too_cheap", tone: "bad" },
  price_below: { key: "simple_s_cheap", tone: "bad" },
  personal_payee: { key: "simple_s_personal_payee", tone: "bad" },
  dm_to_order: { key: "simple_s_dm", tone: "bad" },
  urgency: { key: "simple_s_urgency", tone: "bad" },
  shop_link: { key: "simple_s_link", tone: "bad" },
  official_link: { key: "simple_s_official", tone: "good" },
  marketplace_screen: { key: "simple_s_marketplace", tone: "good" },
};
const PAY_FLAG: Record<string, TKey> = { upi_only: "simple_s_upi_only", advance: "simple_s_advance", no_cod: "simple_s_no_cod" };

export function simpleShopping(r: ShoppingResult, max = MAX_REASONS): SimpleResult {
  const reasons: SimpleReason[] = [];
  const item = r.reference?.label ?? r.product ?? r.brand ?? "";
  const add = (kind: string, key: TKey, vars: Record<string, string>, tone: Tone) => {
    if (reasons.length < max && !reasons.some((x) => x.key === key)) reasons.push({ kind, key, vars, tone });
  };
  // warning signs first, biggest first; good signs only when there is room
  const sorted = [...r.adjustments].sort((a, b) => b.points - a.points);
  for (const a of sorted) {
    if (a.kind === "payment") {
      for (const f of (a.params.flags ?? "").split(",").filter(Boolean)) if (PAY_FLAG[f]) add(a.kind, PAY_FLAG[f], {}, "bad");
      continue;
    }
    const m = SHOP_REASONS[a.kind];
    if (m && !(m.tone === "good" && r.verdict !== "ok")) add(a.kind, m.key, { item, site: a.params.site ?? "" }, m.tone);
    // a price this far under the brand's real prices: say plainly it may be fake (right after the price reason)
    if (m?.key === "simple_s_too_cheap" && r.adjustments.some((x) => ["stats_floor", "impossible_floor", "price_impossible"].includes(x.kind)))
      add("fake_product", "simple_s_fake_product", {}, "bad");
  }
  if (!reasons.length) add("none", "simple_s_none", {}, "good");
  const headline: TKey = r.verdict === "fake" ? "simple_h_shop_fake" : r.verdict === "careful" ? "simple_h_shop_careful" : "simple_h_shop_ok";
  return { headline, level: shoppingRisk(r.score), reasons, actions: ["sh_tip_advance", "sh_tip_cod", "sh_tip_upi"], help: r.verdict === "fake" };
}

/** every simple_* key, for the writing-rule tests */
export const BANNED_WORDS = ["model", "probability", "tf-idf", "weight", "domain", "https", "url", "ocr", "feature", "score", "classifier", "token"];
