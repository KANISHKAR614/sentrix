"use client";

import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  Briefcase,
  Clock,
  Globe,
  Hash,
  Info,
  KeyRound,
  Link2,
  Link2Off,
  LinkIcon,
  Lock,
  Package,
  Phone,
  Scissors,
  ServerCog,
  ShieldAlert,
  ShieldX,
  Sparkles,
  Languages,
  Type,
  UserX,
  type LucideIcon,
  MessageCircle,
  ShoppingBag,
  Store,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SectionCard, VERDICT_STYLE, VerdictBadge, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import type { AnalyzeResult, Evidence, UrlResult } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import type { ScoreAdjustment } from "@/lib/api";
import { LEGIT_KINDS, categoryText, evidenceDetail, evidenceLabel, explanation } from "@/lib/render";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";

export const EVIDENCE_ICON: Record<string, LucideIcon> = {
  urgency: Clock,
  credentials: KeyRound,
  money: Banknote,
  threat: ShieldX,
  delivery: Package,
  job: Briefcase,
  link: LinkIcon,
  phone: Phone,
  model_terms: Sparkles,
  url_ip: ServerCog,
  url_shortener: Scissors,
  url_no_https: Lock,
  url_suspicious_word: Type,
  url_suspicious_tld: Globe,
  url_long: Link2,
  url_many_subdomains: Globe,
  url_hyphens: Hash,
  url_many_special: Hash,
  url_model: ShieldAlert,
  official_link: BadgeCheck,
  brand_mismatch: Link2Off,
  sender_dlt: BadgeCheck,
  sender_mobile: UserX,
  whatsapp_chat: MessageCircle,
  whatsapp_claim: UserX,
};

const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The transparent combined score, line by line (absent on results saved before Phase 3B). */
function ScoreBreakdownList({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  const b = r.score_breakdown;
  if (!b) return null;
  const label = (a: ScoreAdjustment) => {
    const p = a.params;
    switch (a.kind) {
      case "url_risk": return t("sb_url_risk", { pct: p.pct ?? "" });
      case "official_link": return t("sb_official_link", { brand: p.brand ?? "" });
      case "brand_mismatch": return t("sb_brand_mismatch", { brand: p.brand ?? "", domain: p.domain ?? "" });
      case "sender_dlt": return t("sb_sender_dlt", { sender: p.sender ?? "" });
      case "sender_mobile": return t("sb_sender_mobile", { category: categoryText(t, p.category ?? "") });
      case "shortener_floor": return t("sb_shortener_floor");
      case "shortener_word": return t("sb_shortener_word");
      case "whatsapp_claim": return t("sb_whatsapp_claim");
    }
  };
  return (
    <div className="mt-4 rounded-xl border bg-background/60 p-3 text-sm">
      <div className="text-xs font-medium text-muted-foreground">{t("sb_title")}</div>
      <dl className="mt-2 space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="min-w-0">{t(b.base_source === "shortener" ? "sb_base_shortener" : b.base_source === "url" ? "sb_base_url" : "sb_base_message")}</dt>
          <dd className="shrink-0 font-medium tabular-nums">{fmtPts(Math.round(b.base * 1000) / 10)}</dd>
        </div>
        {b.adjustments.map((a) => (
          <div key={a.kind} className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0 break-words text-muted-foreground">{label(a)}</dt>
            <dd className={cn("shrink-0 font-medium tabular-nums", a.points < 0 ? "text-safe" : "text-scam")}>
              {a.points > 0 ? "+" : "−"}{fmtPts(Math.abs(a.points))}
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t pt-1.5">
          <dt className="min-w-0 font-medium">
            {t("sb_final")}
            {b.clipped && <span className="ml-1 text-xs font-normal text-muted-foreground">({t("sb_clipped")})</span>}
          </dt>
          <dd className="shrink-0 font-semibold tabular-nums">{pct(b.final)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Gauge({ value, color }: { value: number; color: string }) {
  // counts up from 0 over 0.9s, ease-out (instant with reduced motion)
  const reduce = useReducedMotion();
  const [anim, setAnim] = useState(0);
  const v = reduce ? value : anim;
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      setAnim(value * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return (
    <div className="relative mx-auto aspect-[2/1.15] w-full max-w-[260px]">
      <svg viewBox="0 0 200 115" className="size-full" aria-hidden>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--muted)" strokeWidth="16" strokeLinecap="round" />
        {/* threshold ticks at 40% and 70% */}
        {[0.4, 0.7].map((p) => {
          const a = Math.PI * (1 - p);
          return <line key={p} x1={100 + 66 * Math.cos(a)} y1={100 - 66 * Math.sin(a)} x2={100 + 94 * Math.cos(a)} y2={100 - 94 * Math.sin(a)} stroke="var(--card)" strokeWidth="3" />;
        })}
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" style={{ strokeDasharray: `${v * 251.3} 251.3` }} />
      </svg>
      <div className="absolute inset-x-0 bottom-1 text-center">
        <div className="text-4xl font-bold tabular-nums tracking-tight">{Math.round(v * 100)}%</div>
      </div>
    </div>
  );
}

export function VerdictCard({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  const s = VERDICT_STYLE[r.verdict];
  const maxUrl = r.urls.length ? Math.max(...r.urls.map((u) => u.probability)) : null;
  return (
    <section className={cn("@container overflow-hidden rounded-2xl border bg-card shadow-soft")} aria-live="polite">
      <div className={cn("h-1.5", r.verdict === "scam" ? "bg-scam" : r.verdict === "suspicious" ? "bg-warn" : "bg-safe")} />
      <div className="grid gap-6 p-5 @xl:grid-cols-[minmax(0,220px)_1fr] sm:p-6">
        <div>
          <Gauge value={r.probability} color={s.color} />
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("gauge_label")}</p>
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("verdict_card")}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h2 className={cn("text-2xl font-bold tracking-tight", s.text)}>{t(s.key)}</h2>
            <VerdictBadge verdict={r.verdict} />
          </div>
          <p className="mt-3 text-sm leading-relaxed">{explanation(t, r)}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-muted/70 p-3">
              <dt className="break-words text-xs text-muted-foreground">{t("message_prob")}</dt>
              <dd className="font-semibold tabular-nums">{r.message.probability == null ? t("not_used") : pct(r.message.probability)}</dd>
            </div>
            <div className="rounded-xl bg-muted/70 p-3">
              <dt className="break-words text-xs text-muted-foreground">{t("url_prob")}</dt>
              <dd className="font-semibold tabular-nums">{maxUrl == null ? t("not_used") : pct(maxUrl)}</dd>
            </div>
          </dl>
          <ScoreBreakdownList r={r} />
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <b className="font-medium">{t("scoring_rule")}:</b> {t("prob_rule")}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}

export function TamilNotice({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  if (!r.tamil_limited) return null;
  return (
    <div role="note" className="flex gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
      <div>
        <div className="font-semibold text-warn">{t("tamil_notice_title")}</div>
        <p className="mt-1">{t("tamil_limited_text")}</p>
      </div>
    </div>
  );
}

/** Original message plus the English translation the model actually scored (translate-then-analyse). */
export function TranslationPanel({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  if (!r.translated || !r.translation) return null;
  const src = r.detected_language ?? "en";
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/30 bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
          <Languages className="size-3.5 shrink-0" aria-hidden /> {t("tr_badge")}
        </span>
      </div>
      <h3 className="mt-4 text-xs font-medium text-muted-foreground">
        {t("tr_original")} · {t(`lang_name_${src}` as TKey)}
      </h3>
      <blockquote lang={src} className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl border bg-muted/50 p-3 text-sm leading-relaxed">
        {r.original_text}
      </blockquote>
      <details className="group mt-3 rounded-xl border bg-background/60">
        <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-medium hover:bg-muted/60">{t("tr_details")}</summary>
        <div className="border-t px-3 py-3">
          <p lang="en" className="whitespace-pre-wrap break-words text-sm leading-relaxed">{r.translation}</p>
          <p className="mt-2 text-xs text-muted-foreground">{t("tr_note")}</p>
        </div>
      </details>
    </section>
  );
}

function EvidenceRow({ e, r }: { e: Evidence; r: AnalyzeResult }) {
  const { t } = useLang();
  const Icon = EVIDENCE_ICON[e.kind] ?? AlertTriangle;
  const strong = !["link", "url_no_https", "url_long", "phone"].includes(e.kind);
  const legit = LEGIT_KINDS.has(e.kind);
  return (
    <li className="flex gap-3 rounded-xl border bg-background/60 p-3">
      <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", legit ? "bg-safe-soft text-safe" : strong ? "bg-scam-soft text-scam" : "bg-warn-soft text-warn")}>
        <Icon className="size-4" aria-hidden />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium">{evidenceLabel(t, e)}</div>
        <div className="break-words text-sm text-muted-foreground">{evidenceDetail(t, e, r)}</div>
      </div>
    </li>
  );
}

export function EvidenceList({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  const messageEv = r.evidence.filter((e) => e.source === "message");
  return (
    <SectionCard title={t("why_flagged")} subtitle={t("evidence")} icon={ShieldAlert}>
      {messageEv.length === 0 && r.urls.every((u) => u.evidence.length === 0) ? (
        <p className="text-sm text-muted-foreground">{t("no_evidence")}</p>
      ) : (
        <ul className="space-y-2">
          {(messageEv.length ? messageEv : r.evidence).map((e) => (
            <EvidenceRow key={e.id} e={e} r={r} />
          ))}
        </ul>
      )}
      {r.message.top_terms.length > 0 && (
        <div className="mt-5">
          <div className="text-xs font-medium text-muted-foreground">{t("top_terms")}</div>
          <ul className="mt-2 flex flex-wrap gap-2">
            {r.message.top_terms.map((tt) => (
              <li key={tt.term} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                “{tt.term}”<span className="tabular-nums text-muted-foreground">+{tt.weight.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}

const FEATURE_ORDER = [
  "url_length", "host_length", "num_dots", "num_hyphens", "num_digits", "num_special",
  "has_ip_host", "uses_https", "is_shortener", "num_subdomains", "suspicious_words_count", "tld_suspicious",
];
const BOOL = new Set(["has_ip_host", "uses_https", "is_shortener", "tld_suspicious"]);

function UrlItem({ u, r }: { u: UrlResult; r: AnalyzeResult }) {
  const { t } = useLang();
  const level = u.probability >= 0.7 ? "scam" : u.probability >= 0.4 ? "suspicious" : "safe";
  const s = VERDICT_STYLE[level];
  const ev = u.evidence.filter((e) => e.kind !== "url_model");
  return (
    <li className="rounded-xl border bg-background/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="break-all font-mono text-sm">{u.url}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {t("domain")}: <span className="font-mono">{u.domain}</span>
          </div>
        </div>
        <div className="text-right">
          <div className={cn("text-xl font-bold tabular-nums", s.text)}>{pct(u.probability)}</div>
          <div className="text-xs text-muted-foreground">{t("url_probability")}</div>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${Math.round(u.probability * 100)}%`, background: s.color }} />
      </div>
      {ev.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {ev.map((e) => {
            const Icon = EVIDENCE_ICON[e.kind] ?? AlertTriangle;
            return (
              <li key={e.id} title={evidenceDetail(t, e, r)} className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-medium text-warn">
                <Icon className="size-3.5" aria-hidden /> {evidenceLabel(t, e)}
                {e.kind === "url_suspicious_word" && <span className="font-mono">: {e.terms.join(", ")}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer rounded text-xs font-medium text-muted-foreground hover:text-foreground">{t("features")}</summary>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
          {FEATURE_ORDER.filter((f) => f in u.features).map((f) => (
            <div key={f} className="flex justify-between gap-2 border-b border-dashed py-1">
              <dt className="min-w-0 break-words text-xs text-muted-foreground">{t(`feat_${f}` as TKey)}</dt>
              <dd className="text-xs font-medium tabular-nums">{BOOL.has(f) ? (u.features[f] ? t("yes") : t("no")) : u.features[f]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

export function UrlBreakdown({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  return (
    <SectionCard title={t("url_breakdown")} icon={Link2}>
      {r.urls.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LinkIcon className="size-4" aria-hidden /> {t("no_urls")}
        </p>
      ) : (
        <ul className="space-y-3">
          {r.urls.map((u) => (
            <UrlItem key={u.id} u={u} r={r} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** Fix A: the text is a copied web / shopping page, so no message verdict is shown unless the user insists. */
export function PageNotice({ r, onAnalyseAnyway, onCheckOffer, pending }: {
  r: AnalyzeResult; onAnalyseAnyway: () => void; onCheckOffer?: () => void; pending: boolean;
}) {
  const { t } = useLang();
  const pd = r.page_detected;
  if (!pd) return null;
  if (pd.message_analyzed) {
    return (
      <p role="note" className="flex gap-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
        <Store className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
        {t("page_low")}
      </p>
    );
  }
  return (
    <section className="rounded-2xl border border-warn/40 bg-card p-5 shadow-soft sm:p-6" aria-live="polite">
      <div className="flex items-start gap-3">
        <Store className="mt-1 h-6 w-6 shrink-0 text-warn" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">{t("page_title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("page_body")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {onCheckOffer && (
              <button type="button" onClick={onCheckOffer} disabled={pending}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50">
                <ShoppingBag className="size-4" aria-hidden />
                {t("page_check_offer")}
              </button>
            )}
            <button type="button" onClick={onAnalyseAnyway} disabled={pending}
              className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50">
              {t("page_anyway")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
