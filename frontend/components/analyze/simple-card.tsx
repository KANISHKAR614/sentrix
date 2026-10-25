"use client";

import {
  AlertOctagon, AlertTriangle, BadgeCheck, ChevronDown, Clock, EyeOff, Gift, Hash, KeyRound, Link2, Link2Off, LockOpen,
  MessageCircle, Package, Phone, ShieldAlert, ShieldCheck, ShieldX, Store, Tag, UserX, Wallet, Briefcase, CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { useLang } from "@/components/lang";
import type { TKey } from "@/lib/i18n";
import { categoryText } from "@/lib/render";
import type { RiskLevel, SimpleReason, SimpleResult } from "@/lib/simple";
import { cn } from "@/lib/utils";

export type Tone3 = "danger" | "warning" | "success";

const TONE: Record<Tone3, { icon: LucideIcon; text: string; bar: string; soft: string }> = {
  danger: { icon: AlertOctagon, text: "text-scam", bar: "bg-scam", soft: "bg-scam-soft" },
  warning: { icon: AlertTriangle, text: "text-warn", bar: "bg-warn", soft: "bg-warn-soft" },
  success: { icon: ShieldCheck, text: "text-safe", bar: "bg-safe", soft: "bg-safe-soft" },
};

const REASON_ICON: Record<string, LucideIcon> = {
  brand_mismatch: Link2Off, whatsapp_claim: MessageCircle, sender_mobile: UserX, credentials: KeyRound, threat: ShieldX,
  delivery: Package, job: Briefcase, money: Gift, urgency: Clock, url_hyphens: Link2Off, url_ip: Hash, url_shortener: EyeOff,
  url_model: ShieldAlert, url_suspicious_word: Link2, url_suspicious_tld: Link2, url_no_https: LockOpen, whatsapp_chat: MessageCircle,
  phone: Phone, model_terms: AlertTriangle, official_link: BadgeCheck, sender_dlt: BadgeCheck,
  price_impossible: Tag, price_far_below: Tag, price_far_below_usual: Tag, price_below: Tag, payment: Wallet, personal_payee: Wallet,
  dm_to_order: MessageCircle, shop_link: Link2Off, marketplace_screen: Store, fake_product: ShieldAlert,
};

const LEVELS: RiskLevel[] = ["low", "medium", "high", "very_high"];
const LEVEL_COLOR: Record<RiskLevel, string> = { low: "bg-safe", medium: "bg-warn", high: "bg-scam", very_high: "bg-scam" };

/** Four-step risk meter: words, not decimals (the percentage is in the technical details). */
export function RiskMeter({ level }: { level: RiskLevel }) {
  const { t } = useLang();
  const n = LEVELS.indexOf(level);
  return (
    <div className="flex items-center gap-3" data-testid="risk-level">
      <span className="text-sm text-muted-foreground">{t("simple_level")}:</span>
      <span className="flex gap-1" aria-hidden>
        {LEVELS.map((l, i) => (
          <span key={l} className={cn("h-2 w-7 rounded-full", i <= n ? LEVEL_COLOR[level] : "bg-muted")} />
        ))}
      </span>
      <span className="text-sm font-semibold">{t(`simple_level_${level}` as TKey)}</span>
    </div>
  );
}

function ReasonRow({ r }: { r: SimpleReason }) {
  const { t } = useLang();
  const Icon = r.tone === "good" ? CheckCircle2 : (REASON_ICON[r.kind] ?? AlertTriangle);
  const vars = { ...r.vars, ...(r.vars.who ? { who: categoryText(t, r.vars.who) } : {}) };
  return (
    <li className="flex items-start gap-3">
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", r.tone === "good" ? "bg-safe-soft text-safe" : "bg-scam-soft text-scam")}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="pt-1 text-base leading-snug">{t(r.key, vars)}</span>
    </li>
  );
}

/**
 * The plain-language result: big verdict sentence, risk level, "Why?" (max 3 reasons), "What should I do?",
 * then everything technical collapsed under "Show technical details".
 */
export function SimpleCard({ simple, tone, kicker, main, note, footer, technical, testId }: {
  simple: SimpleResult;
  tone: Tone3;
  kicker?: React.ReactNode;
  /** one extra sentence under the verdict (e.g. the usual price) */
  main?: React.ReactNode;
  note?: React.ReactNode;
  footer?: React.ReactNode;
  technical?: React.ReactNode;
  testId?: string;
}) {
  const { t } = useLang();
  const s = TONE[tone];
  const Icon = s.icon;
  const good = simple.reasons.every((r) => r.tone === "good");
  return (
    <section data-testid={testId} className="overflow-hidden rounded-2xl border bg-card shadow-soft" aria-live="polite">
      <div className={cn("h-1.5", s.bar)} />
      <div className="space-y-5 p-5 sm:p-6">
        {kicker}
        <div className="flex items-start gap-4">
          <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", s.soft)}>
            <Icon className={cn("size-7", s.text)} aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className={cn("text-2xl font-bold leading-tight tracking-tight", s.text)} data-testid="simple-headline">{t(simple.headline)}</h2>
            {main && <p className="mt-2 text-base leading-relaxed">{main}</p>}
          </div>
        </div>
        <RiskMeter level={simple.level} />
        {note}
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t(good ? "simple_good_signs" : "simple_why")}</h3>
          <ul className="mt-3 space-y-3" data-testid="simple-reasons">
            {simple.reasons.map((r) => <ReasonRow key={r.key} r={r} />)}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t("simple_what")}</h3>
          <ul className="mt-3 space-y-2">
            {simple.actions.map((k) => (
              <li key={k} className="flex items-start gap-3 text-base">
                <CheckCircle2 className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                <span>{t(k)}</span>
              </li>
            ))}
          </ul>
        </div>
        {simple.help && (
          <p data-testid="simple-help" className="flex items-start gap-3 rounded-xl border border-scam/30 bg-scam-soft p-3 text-sm font-medium">
            <Phone className="mt-0.5 size-4 shrink-0 text-scam" aria-hidden />
            {t("simple_help")}
          </p>
        )}
        {footer}
        {technical && (
          <details className="group rounded-xl border bg-background/60" data-testid="technical">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium">
              {t("simple_tech")}
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="space-y-4 border-t p-3 sm:p-4">{technical}</div>
          </details>
        )}
      </div>
    </section>
  );
}
