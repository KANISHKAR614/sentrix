"use client";

import { AlertOctagon, AlertTriangle, ShieldCheck, type LucideIcon } from "lucide-react";
import { useLang } from "@/components/lang";
import type { Verdict } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const VERDICT_STYLE: Record<
  Verdict,
  { key: TKey; icon: LucideIcon; text: string; bg: string; ring: string; color: string }
> = {
  scam: { key: "verdict_scam", icon: AlertOctagon, text: "text-scam", bg: "bg-scam-soft", ring: "ring-scam/30", color: "var(--scam)" },
  suspicious: { key: "verdict_suspicious", icon: AlertTriangle, text: "text-warn", bg: "bg-warn-soft", ring: "ring-warn/30", color: "var(--warn)" },
  safe: { key: "verdict_safe", icon: ShieldCheck, text: "text-safe", bg: "bg-safe-soft", ring: "ring-safe/30", color: "var(--safe)" },
};

export function VerdictBadge({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { t } = useLang();
  const s = VERDICT_STYLE[verdict];
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
        s.bg,
        s.text,
        s.ring,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {t(s.key)}
    </span>
  );
}

export function StatTile({
  label,
  value,
  icon: Icon,
  tone = "brand",
  hint,
}: {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  tone?: "brand" | "scam" | "warn" | "safe";
  hint?: string;
}) {
  const tones = {
    brand: "bg-secondary text-primary",
    scam: "bg-scam-soft text-scam",
    warn: "bg-warn-soft text-warn",
    safe: "bg-safe-soft text-safe",
  };
  return (
    <div className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-soft">
      <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl", tones[tone])}>
        <Icon className="size-5" aria-hidden />
      </div>
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
        {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  summary,
  icon: Icon,
  action,
  children,
  className,
  id,
}: {
  title: string;
  subtitle?: string;
  /** one plain-language sentence: what this card means */
  summary?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("rounded-2xl border bg-card shadow-soft", className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 [&>*]:max-w-full">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
              <Icon className="size-4" aria-hidden />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {action}
      </header>
      <div className="p-5">
        {summary && <p className="mb-4 rounded-xl bg-muted/50 px-3 py-2 text-small">{summary}</p>}
        {children}
      </div>
    </section>
  );
}

export function EmptyState({ icon: Icon, title, subtitle, children }: { icon: LucideIcon; title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-card/50 px-6 py-16 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-secondary text-primary">
        <Icon className="size-7" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-muted-foreground">{subtitle}</p>
      {children}
    </div>
  );
}

export const pct = (p: number | null | undefined) => (p == null ? "–" : `${Math.round(p * 100)}%`);

export function MeasuredEn({ className }: { className?: string }) {
  const { t } = useLang();
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground", className)}>
      <span className="size-1.5 shrink-0 rounded-full bg-brand-cyan" aria-hidden />
      {t("measured_en")}
    </span>
  );
}
