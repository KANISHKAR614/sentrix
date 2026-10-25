"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight, BrainCircuit, Database, ExternalLink, EyeOff, FileText, GraduationCap, Languages, Lock, Network, ScanSearch,
  ShieldCheck, ShoppingBag, Trash2, Upload, UserRound, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { SimpleCard } from "@/components/analyze/simple-card";
import { useLanguageStatus } from "@/components/app/language-support";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { type AnalyzeResult, getMetrics } from "@/lib/api";
import { DATASETS } from "@/lib/datasets";
import example from "@/lib/example-result.json";
import type { TKey } from "@/lib/i18n";
import { LANGS, NATIVE_NAME } from "@/lib/locales";
import { simpleMessage } from "@/lib/simple";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

// page-enter fade in CSS (not JS), so text is painted before hydration
const fadeUp = (i = 0) => ({ style: { animationDelay: `${i * 40}ms` } });

export function PageHeader({ title, sub, children }: { title: TKey; sub: TKey; children?: React.ReactNode }) {
  const { t } = useLang();
  return (
    <header className="animate-fade-up max-w-3xl">
      <h1 className="text-[2rem] leading-[2.5rem] font-semibold tracking-[-0.02em] sm:text-h1">{t(title)}</h1>
      <p className="mt-3 text-body text-muted-foreground">{t(sub)}</p>
      {children}
    </header>
  );
}

function IconSquare({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("grid size-11 place-items-center rounded-xl bg-accent text-accent-foreground ring-1 ring-primary/20", className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

// ------------------------------------------------------------------------------------------------ /features
const FEATURES: { icon: LucideIcon; title: TKey; desc: TKey; href?: string }[] = [
  { icon: ShieldCheck, title: "f_detect", desc: "fe_detect_d", href: "/analyze" },
  { icon: BrainCircuit, title: "f_explain", desc: "fe_explain_d" },
  { icon: Network, title: "f_graph", desc: "fe_graph_d" },
  { icon: Languages, title: "f_languages", desc: "fe_languages_d", href: "/languages" },
  { icon: ShoppingBag, title: "nav_shopping", desc: "fe_shopping_d", href: "/analyze?mode=shopping" },
];

export function FeaturesPage() {
  const { t } = useLang();
  const r = example as unknown as AnalyzeResult;
  return (
    <div className="space-y-16">
      <PageHeader title="features_title" sub="features_sub" />
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => {
          const body = (
            <>
              <IconSquare icon={f.icon} />
              <h2 className="mt-5 text-h3">{t(f.title)}</h2>
              <p className="mt-2 text-small text-muted-foreground">{t(f.desc)}</p>
              {f.href && <span className="mt-4 inline-flex items-center gap-1 text-small font-medium text-primary">{t("fe_try")} <ArrowRight className="size-4" aria-hidden /></span>}
            </>
          );
          const cls = "block h-full rounded-2xl border bg-card p-6 shadow-soft transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-glow";
          return (
            <div key={f.title} {...fadeUp(i)} className="animate-fade-up">
              {f.href ? <Link href={f.href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}
            </div>
          );
        })}
      </section>

      <section aria-labelledby="ds-title">
        <h2 id="ds-title" className="text-h2">{t("ds_title")}</h2>
        <p className="mt-2 max-w-3xl text-body text-muted-foreground">{t("ds_sub")}</p>
        <ul className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {DATASETS.map((d) => (
            <li key={d.url}>
              <a href={d.url} target="_blank" rel="noreferrer"
                className="flex h-full items-start gap-3 rounded-2xl border bg-card p-4 transition-colors duration-150 hover:border-border-strong hover:bg-muted/40">
                <Database className="mt-0.5 size-5 shrink-0 text-brand-cyan" aria-hidden />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-small font-semibold">{d.name} <ExternalLink className="size-3.5 text-subtle" aria-hidden /></span>
                  <span className="mt-1 block text-caption text-muted-foreground">{t(d.useKey)}{d.licence && ` · ${d.licence}`}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ex-title" className="grid items-start gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id="ex-title" className="text-h2">{t("ex_out_title")}</h2>
          <p className="mt-3 text-body text-muted-foreground">{t("ex_out_sub")}</p>
          <blockquote className="mt-4 rounded-xl border bg-muted/40 p-4 font-mono text-small">{r.report.masked_text}</blockquote>
          <p className="mt-3 text-caption text-subtle">{t("ex_out_note", { version: r.model_version })}</p>
        </div>
        <div className="lg:col-span-7">
          <SimpleCard simple={simpleMessage(r)} tone="danger" testId="example-output" />
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ /how-it-works
const STEPS: { icon: LucideIcon; title: TKey; desc: TKey }[] = [
  { icon: Upload, title: "hw_s1", desc: "hw_s1_d" },
  { icon: Languages, title: "hw_s2", desc: "hw_s2_d" },
  { icon: ScanSearch, title: "hw_s3", desc: "hw_s3_d" },
  { icon: Network, title: "hw_s4", desc: "hw_s4_d" },
];
const DECIDES: TKey[] = ["hw_d1", "hw_d2", "hw_d3", "hw_d4", "hw_d5"];

export function HowPage() {
  const { t } = useLang();
  return (
    <div className="space-y-16">
      <PageHeader title="how_title" sub="hw_sub" />
      <ol className="relative grid gap-8 md:grid-cols-4 md:gap-6">
        {/* the connecting line: vertical on phones, horizontal from md */}
        <span aria-hidden className="absolute left-[21px] top-2 bottom-2 w-px bg-border-strong md:left-6 md:right-6 md:top-[22px] md:bottom-auto md:h-px md:w-auto" />
        {STEPS.map((s, i) => (
          <li key={s.title} {...fadeUp(i)} className="animate-fade-up relative flex gap-4 md:flex-col">
            <span className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full border-2 border-primary bg-background text-small font-semibold text-primary tabular-nums">{i + 1}</span>
            <div>
              <h2 className="flex items-center gap-2 text-h3"><s.icon className="size-5 text-brand-cyan" aria-hidden /> {t(s.title)}</h2>
              <p className="mt-2 text-small text-muted-foreground">{t(s.desc)}</p>
            </div>
          </li>
        ))}
      </ol>
      <section aria-labelledby="decides" className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 id="decides" className="text-h2">{t("hw_decides")}</h2>
          <p className="mt-3 text-body text-muted-foreground">{t("hw_decides_sub")}</p>
        </div>
        <ul className="space-y-4 lg:col-span-8">
          {DECIDES.map((k, i) => (
            <li key={k} className="flex gap-4 rounded-2xl border bg-card p-5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-small font-semibold tabular-nums">{i + 1}</span>
              <p className="text-body">{t(k)}</p>
            </li>
          ))}
        </ul>
      </section>
      <Button asChild className="h-11 rounded-xl px-5 text-base">
        <Link href="/analyze">{t("cta_analyze")} <ArrowRight /></Link>
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ /languages
export function LanguagesPage() {
  const { t } = useLang();
  const q = useQuery({ queryKey: ["metrics"], queryFn: getMetrics });
  const { ui, analysis, evaluated } = useLanguageStatus(q.data);
  return (
    <div className="space-y-12">
      <PageHeader title="lp_title" sub="lp_sub" />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LANGS.map((l, i) => {
          const a = analysis(l);
          const ev = evaluated(l);
          return (
            <li key={l} {...fadeUp(i)} className="animate-fade-up rounded-2xl border bg-card p-6 shadow-soft">
              <div lang={l} className="text-h2">{NATIVE_NAME[l]}</div>
              <div className="text-small text-muted-foreground">{t(`lang_name_${l}` as TKey)}</div>
              <dl className="mt-5 space-y-3 text-small">
                <div><dt className="text-caption text-subtle">{t("ls_col_ui")}</dt><dd>{ui(l)}</dd></div>
                <div><dt className="text-caption text-subtle">{t("ls_col_analysis")}</dt><dd className={cn(a.tone === "warn" && "text-warn")}>{a.text}</dd></div>
                <div><dt className="text-caption text-subtle">{t("ls_col_eval")}</dt>
                  <dd className={cn(ev.done ? "font-medium" : "text-muted-foreground")}>{q.isLoading ? "…" : ev.text}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
      <p className="text-small text-muted-foreground">{t("lp_note")} <Link href="/metrics" className="font-medium text-primary underline-offset-4 hover:underline">{t("nav_metrics")}</Link></p>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ /about
function PersonCard({ initials, name, lines, label, icon: Icon }: { initials: string; name: string; lines: string[]; label: string; icon: LucideIcon }) {
  return (
    <div className="flex gap-4 rounded-2xl border bg-card p-6 shadow-soft">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-h3 text-accent-foreground ring-1 ring-primary/25">{initials}</span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-caption font-medium uppercase tracking-wider text-subtle"><Icon className="size-3.5" aria-hidden /> {label}</div>
        <div className="mt-1 text-h3">{name}</div>
        {lines.map((l) => <div key={l} className="text-small text-muted-foreground">{l}</div>)}
      </div>
    </div>
  );
}

export function AboutPage() {
  const { t } = useLang();
  const privacy: { icon: LucideIcon; key: TKey }[] = [
    { icon: Lock, key: "ab_p1" },
    { icon: EyeOff, key: "ab_p2" },
    { icon: Trash2, key: "ab_p3" },
  ];
  return (
    <div className="space-y-14">
      <PageHeader title="about_title" sub={site.descriptionKey} />
      <section className="grid gap-4 md:grid-cols-2">
        <PersonCard icon={UserRound} label={t("ab_author")} initials={site.author.initials} name={site.author.name}
          lines={[t(site.author.roleKey), site.author.id]} />
        <PersonCard icon={GraduationCap} label={t("about_faculty")} initials={site.faculty.initials} name={site.faculty.name}
          lines={[t(site.faculty.titleKey), t(site.faculty.departmentKey)]} />
      </section>
      <section aria-labelledby="privacy">
        <h2 id="privacy" className="text-h2">{t("ab_privacy")}</h2>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {privacy.map((p) => (
            <li key={p.key} className="rounded-2xl border bg-card p-5">
              <p.icon className="size-5 text-brand-cyan" aria-hidden />
              <p className="mt-3 text-small">{t(p.key)}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-wrap items-center gap-3 text-small text-muted-foreground">
        <FileText className="size-4" aria-hidden /> {t(site.institutionKey)}
      </section>
    </div>
  );
}
