// Generated analysis text (verdict, explanation, evidence, graph labels, report) rendered from the
// locale TEMPLATES using the structured fields of an API result – never live machine translation.
// English output matches the backend's *_en text word for word (see app/i18n_text.py).
import type { AnalyzeResult, ApiErrorBody, Evidence, GraphEdge, GraphNode, Verdict } from "@/lib/api";
import { hasKey, type TKey } from "@/lib/i18n";
import { isLang } from "@/lib/locales";

type T = (key: TKey, vars?: Record<string, string | number>) => string;

// order in which reasons appear in the verdict sentence (same as REASON_PRIORITY in the backend)
const REASON_PRIORITY = ["brand_mismatch", "whatsapp_claim", "sender_mobile", "urgency", "credentials", "threat", "money", "delivery", "job", "url_model", "url_ip",
  "url_shortener", "url_suspicious_word", "url_suspicious_tld", "phone", "model_terms"];

const evKey = (kind: string, part: "label" | "reason" | "detail"): TKey | null => {
  const k = `ev_${kind}_${part}`;
  return hasKey(k) ? k : null;
};

const quote = (terms: string[]) => terms.map((x) => `"${x}"`).join(", ");
const NUMERIC_TERMS = new Set(["url_long", "url_many_subdomains", "url_hyphens", "url_many_special", "url_model"]);
// kinds whose terms are named values (same as NAMED_TERMS in the backend)
const NAMED_TERMS: Record<string, string[]> = {
  official_link: ["brand", "domain"],
  brand_mismatch: ["brand", "domain"],
  sender_dlt: ["sender"],
  sender_mobile: ["sender", "category"],
  whatsapp_claim: ["who"],
};
/** evidence that speaks FOR legitimacy (shown in green, never a reason for a scam verdict) */
export const LEGIT_KINDS = new Set(["official_link", "sender_dlt"]);

export const categoryText = (t: T, c: string) => (hasKey(`cat_${c}`) ? t(`cat_${c}` as TKey) : c);

export const verdictText = (t: T, v: Verdict) => t(`rv_${v}` as TKey);

export function evidenceLabel(t: T, e: Evidence): string {
  const k = evKey(e.kind, "label");
  return k ? t(k) : e.label_en;
}

export function evidenceDetail(t: T, e: Evidence, r?: AnalyzeResult): string {
  const k = evKey(e.kind, "detail");
  if (!k) return e.detail_en;
  const named = NAMED_TERMS[e.kind];
  if (named) {
    const vars = Object.fromEntries(named.map((name, i) => [name, e.terms[i] ?? ""]));
    if (vars.category) vars.category = categoryText(t, vars.category);
    if (vars.who) vars.who = categoryText(t, vars.who);
    return t(k, vars);
  }
  const terms = NUMERIC_TERMS.has(e.kind) ? (e.terms[0] ?? "") : quote(e.terms);
  const url = e.kind === "url_model" ? (r?.urls.find((u) => u.id === e.source)?.url ?? "") : "";
  return t(k, { terms, url });
}

export function explanation(t: T, r: AnalyzeResult): string {
  const kinds = new Set(r.evidence.map((e) => e.kind));
  const reasons: string[] = [];
  for (const k of REASON_PRIORITY) {
    const key = evKey(k, "reason");
    if (!kinds.has(k) || !key) continue;
    const s = t(key);
    if (!reasons.includes(s)) reasons.push(s);
    if (reasons.length === 3) break;
  }
  return t(`expl_${r.verdict}` as TKey, {
    subject: t(r.input_type === "url" ? "subj_url" : "subj_message"),
    pct: Math.round(r.probability * 100),
    reasons: reasons.join(t("list_sep")) || t("no_reasons"),
  });
}

export function reportSummary(t: T, r: AnalyzeResult): string {
  const p = r.message.probability;
  return t("report_tpl", {
    explanation: explanation(t, r),
    msg_pct: p == null ? t("report_na") : `${Math.round(p * 100)}%`,
    n_urls: r.urls.length,
    n_ev: r.evidence.length,
    rule: t("prob_rule"),
  });
}

export function nodeText(t: T, r: AnalyzeResult, n: GraphNode): { label: string; detail: string } {
  switch (n.type) {
    case "message":
      return { label: t("g_message"), detail: n.detail_en };
    case "assessment":
      return {
        label: t("g_assessment", { verdict: verdictText(t, r.verdict), pct: Math.round(r.probability * 100) }),
        detail: explanation(t, r),
      };
    case "report":
      return { label: t("g_report"), detail: reportSummary(t, r) };
    case "evidence": {
      const e = r.evidence.find((x) => x.id === n.id);
      return e ? { label: evidenceLabel(t, e), detail: evidenceDetail(t, e, r) } : { label: n.label_en, detail: n.detail_en };
    }
    default: // url, domain: shown as written
      return { label: n.label_en, detail: n.detail_en };
  }
}

// the edge kind follows from the target node type (see app/graph.py)
const EDGE_BY_TARGET: Record<GraphNode["type"], TKey> = {
  url: "edge_contains",
  domain: "edge_hosted_on",
  evidence: "edge_evidence",
  assessment: "edge_scored_by",
  report: "edge_summarised_in",
  message: "edge_contains",
};

export function edgeText(t: T, r: AnalyzeResult, e: GraphEdge): string {
  const target = r.graph.nodes.find((n) => n.id === e.target);
  return target ? t(EDGE_BY_TARGET[target.type]) : e.label_en;
}

export function apiErrorText(t: T, body: ApiErrorBody, lang: string): string {
  const k = `api_err_${body.error_code}`;
  const code = body.params?.lang;
  // the server's own values ({max_mb}, {mp}, {max_mp}, {language}) fill the locale template
  if (hasKey(k)) return t(k, { ...(body.params ?? {}), language: isLang(code) ? t(`lang_name_${code}`) : (body.params?.language ?? "") });
  // codes with server-side detail (e.g. VALIDATION_ERROR): use the API's own text
  return lang === "ta" ? body.message_ta : body.message_en;
}
