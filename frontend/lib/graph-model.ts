// What the threat graph draws. Built on the client from the API result:
//  * simple view (default): Message -> red flags (max 5, plain words) -> verdict; each link sits next to the message
//    with its website, and the link's own red flags hang off the link;
//  * full view: every node and edge of the API graph (technical labels), as before Phase 4.
// Shopping results get the simple view only (Offer -> reasons -> verdict).
import type { AnalyzeResult, NodeType, ShoppingResult } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { categoryText, edgeText, nodeText } from "@/lib/render";
import { simpleMessage, simpleShopping } from "@/lib/simple";

export type GKind = "message" | "offer" | "flag" | "good" | "link" | "website" | "verdict" | "evidence" | "report";
export type GTone = "danger" | "warning" | "success";
type T = (key: TKey, vars?: Record<string, string | number>) => string;

export interface GNode {
  id: string;
  kind: GKind;
  label: string;
  /** plain explanation for the side panel */
  plain: string;
  /** technical detail (collapsed in the side panel) */
  tech?: string;
  tone?: GTone;
}
export interface GEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}
export interface GraphModel {
  nodes: GNode[];
  edges: GEdge[];
}

export const MAX_FLAGS = 5;

const SHOP_TONE = { fake: "danger", careful: "warning", ok: "success" } as const;
const VERDICT_TONE = { scam: "danger", suspicious: "warning", safe: "success" } as const;

const short = (s: string, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function simpleMessageGraph(t: T, r: AnalyzeResult): GraphModel {
  const s = simpleMessage(r, MAX_FLAGS);
  const nodes: GNode[] = [{ id: "message", kind: "message", label: t("node_message"), plain: r.report.masked_text, tech: r.report.masked_text }];
  const edges: GEdge[] = [];
  const edge = (source: string, target: string, label: TKey) => edges.push({ id: `${source}>${target}`, source, target, label: t(label) });
  for (const u of r.urls) {
    nodes.push({ id: u.id, kind: "link", label: short(u.url), plain: t("gp_link"), tech: u.url });
    edge("message", u.id, "ge_contains");
    if (u.domain) {
      const wid = `site:${u.domain}`;
      if (!nodes.some((n) => n.id === wid)) nodes.push({ id: wid, kind: "website", label: u.domain, plain: t("gp_website"), tech: u.domain });
      edge(u.id, wid, "ge_goes_to");
    }
  }
  const verdict: GNode = {
    id: "verdict", kind: "verdict", label: `${t("simple_level")}: ${t(`simple_level_${s.level}` as TKey)}`,
    plain: t(s.headline), tech: `${Math.round(r.probability * 100)}%`, tone: VERDICT_TONE[r.verdict],
  };
  s.reasons.forEach((x, i) => {
    const vars = { ...x.vars, ...(x.vars.who ? { who: categoryText(t, x.vars.who) } : {}) };
    const text = t(x.key, vars);
    const id = `flag:${i}`;
    const from = x.source && nodes.some((n) => n.id === x.source) ? x.source : "message";
    nodes.push({ id, kind: x.tone === "good" ? "good" : "flag", label: text, plain: text, tech: r.evidence.find((e) => e.kind === x.kind)?.detail_en });
    edge(from, id, x.tone === "good" ? "ge_good_sign" : "ge_red_flag");
    edge(id, "verdict", "ge_leads_to");
  });
  if (!s.reasons.length) edge("message", "verdict", "ge_leads_to");
  nodes.push(verdict);
  return { nodes, edges };
}

/** the API graph as it is, with the old technical labels */
export function fullMessageGraph(t: T, r: AnalyzeResult): GraphModel {
  const KIND: Record<NodeType, GKind> = { message: "message", url: "link", domain: "website", evidence: "evidence", assessment: "verdict", report: "report" };
  const nodes = r.graph.nodes.map((n) => {
    const txt = nodeText(t, r, n);
    return { id: n.id, kind: KIND[n.type], label: short(txt.label, 40), plain: txt.detail, tech: txt.detail, tone: n.type === "assessment" ? VERDICT_TONE[r.verdict] : undefined } satisfies GNode;
  });
  const edges = r.graph.edges.map((e, i) => ({ id: `e${i}`, source: e.source, target: e.target, label: edgeText(t, r, e) }));
  return { nodes, edges };
}

export function shoppingGraph(t: T, r: ShoppingResult): GraphModel {
  const s = simpleShopping(r, MAX_FLAGS);
  const nodes: GNode[] = [{ id: "offer", kind: "offer", label: t("node_offer"), plain: r.masked_text ?? "", tech: r.masked_text ?? "" }];
  const edges: GEdge[] = [];
  const edge = (source: string, target: string, label: TKey) => edges.push({ id: `${source}>${target}`, source, target, label: t(label) });
  for (const i of r.info) {
    const url = i.params.url;
    if (!url || nodes.some((n) => n.tech === url)) continue;
    const id = `link:${nodes.length}`;
    nodes.push({ id, kind: "link", label: short(url), plain: t("gp_link"), tech: url });
    edge("offer", id, "ge_contains");
  }
  s.reasons.forEach((x, i) => {
    const text = t(x.key, x.vars);
    const id = `flag:${i}`;
    nodes.push({ id, kind: x.tone === "good" ? "good" : "flag", label: text, plain: text });
    edge("offer", id, x.tone === "good" ? "ge_good_sign" : "ge_red_flag");
    edge(id, "verdict", "ge_leads_to");
  });
  nodes.push({
    id: "verdict", kind: "verdict", label: `${t("simple_level")}: ${t(`simple_level_${s.level}` as TKey)}`, plain: t(s.headline),
    tech: `${r.score} / 100`, tone: SHOP_TONE[r.verdict],
  });
  return { nodes, edges };
}
