"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  ClipboardPaste,
  FileText,
  GraduationCap,
  Languages,
  Lightbulb,
  Lock,
  Menu,
  Network,
  ScanSearch,
  ServerOff,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import { MeasuredEn, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Logo } from "@/components/logo";
import { LangSelect } from "@/components/lang-select";
import { ThemeToggle } from "@/components/toggles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { API_URL, getMetrics } from "@/lib/api";
import { site } from "@/lib/site";

const fade = {
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.45, ease: "easeOut" as const },
};

function Navbar() {
  const { t } = useLang();
  const links = [
    { href: "#features", label: t("nav_features") },
    { href: "#how", label: t("nav_how") },
    { href: "#about", label: t("nav_about") },
  ];
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label={t("aria_nav_main")}>
          {links.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LangSelect className="hidden sm:inline-flex" />
          <ThemeToggle />
          <Button asChild size="lg" className="hidden h-9 rounded-full px-4 sm:inline-flex">
            <Link href="/analyze">
              {t("nav_try")} <ArrowRight />
            </Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-9 rounded-full md:hidden" aria-label={t("open_menu")}>
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72" closeLabel={t("close")}>
              <SheetHeader>
                <SheetTitle>SENTRIX</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label={t("aria_nav_mobile")}>
                {links.map((l) => (
                  <a key={l.href} href={l.href} className="rounded-lg px-3 py-2.5 hover:bg-muted">
                    {l.label}
                  </a>
                ))}
                <LangSelect className="mt-3 self-start" align="start" />
                <Button asChild className="mt-4 h-10 rounded-full">
                  <Link href="/analyze">{t("nav_try")}</Link>
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

function MetricsPreview() {
  const { t } = useLang();
  const q = useQuery({ queryKey: ["metrics"], queryFn: getMetrics });
  const lr = q.data?.text.logistic_regression.overall;
  const tiles = [
    { label: t("preview_f1"), value: pct(lr?.f1) },
    { label: t("preview_precision"), value: pct(lr?.precision) },
    { label: t("preview_recall"), value: pct(lr?.recall) },
    { label: t("preview_dataset"), value: q.data?.dataset.text_rows.toLocaleString() },
  ];
  return (
    <div className="relative rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
      <div className="absolute -inset-px -z-10 rounded-2xl bg-gradient-to-br from-brand/20 via-transparent to-brand-cyan/20 blur-xl" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <BarChart3 className="size-4 text-brand-cyan" aria-hidden /> {t("preview_title")}
          </div>
          <p className="text-xs text-muted-foreground">{t("preview_sub")}</p>
          <MeasuredEn className="mt-2" />
        </div>
        <span className="relative mt-1 flex size-2.5">
          <span className={`absolute inline-flex size-full rounded-full ${q.isError ? "bg-scam" : "animate-ping bg-safe/60"}`} />
          <span className={`relative inline-flex size-2.5 rounded-full ${q.isError ? "bg-scam" : "bg-safe"}`} />
        </span>
      </div>
      {q.isError ? (
        <div className="mt-6 flex items-center gap-3 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
          <ServerOff className="size-5 shrink-0" aria-hidden /> {t("preview_offline")}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-xl bg-muted/70 p-4">
              <div className="text-xs text-muted-foreground">{tile.label}</div>
              {q.isLoading ? (
                <Skeleton className="mt-2 h-7 w-16" />
              ) : (
                <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{tile.value}</div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {t("preview_urls")}: <b className="tabular-nums text-foreground">{q.data?.dataset.url_rows.toLocaleString() ?? "–"}</b>
        </span>
        <span className="font-mono">{q.data?.model_version ?? "…"}</span>
      </div>
    </div>
  );
}

function Hero() {
  const { t } = useLang();
  const badges = [
    { icon: Lightbulb, label: t("badge_xai") },
    { icon: Languages, label: t("badge_languages") },
    { icon: Lock, label: t("badge_privacy") },
  ];
  return (
    <section className="relative overflow-hidden">
      <div className="bg-grid absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.1fr_0.9fr]">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5 text-brand-cyan" aria-hidden /> {t("hero_eyebrow")}
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            <span className="bg-gradient-to-r from-brand to-cyan-600 bg-clip-text text-transparent dark:from-blue-300 dark:to-cyan-300">
              {t("hero_title")}
            </span>
          </h1>
          <p className="mt-5 text-lg font-medium text-foreground/90 sm:text-xl">{t("hero_tagline")}</p>
          <p className="mt-5 max-w-xl text-muted-foreground">{t("hero_sub")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-11 rounded-full px-6 text-base">
              <Link href="/analyze">
                <ScanSearch /> {t("cta_analyze")}
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-11 rounded-full px-6 text-base">
              <Link href="/metrics">
                <BarChart3 /> {t("cta_metrics")}
              </Link>
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap gap-2">
            {badges.map((b) => (
              <li key={b.label} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground">
                <b.icon className="size-3.5" aria-hidden /> {b.label}
              </li>
            ))}
          </ul>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
          <MetricsPreview />
        </motion.div>
      </div>
    </section>
  );
}

function Features() {
  const { t } = useLang();
  const items = [
    { icon: ShieldCheck, title: t("f_detect"), desc: t("f_detect_d") },
    { icon: BrainCircuit, title: t("f_explain"), desc: t("f_explain_d") },
    { icon: Network, title: t("f_graph"), desc: t("f_graph_d") },
    { icon: Languages, title: t("f_languages"), desc: t("f_languages_d") },
  ];
  return (
    <section id="features" className="scroll-mt-20 border-t bg-card/40">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <motion.div {...fade} className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight">{t("features_title")}</h2>
          <p className="mt-2 text-muted-foreground">{t("features_sub")}</p>
        </motion.div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((f, i) => (
            <motion.div key={f.title} {...fade} transition={{ ...fade.transition, delay: i * 0.06 }} className="group rounded-2xl border bg-card p-6 shadow-soft transition-shadow hover:shadow-md">
              <div className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-brand to-cyan-600 text-white">
                <f.icon className="size-5" aria-hidden />
              </div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

function How() {
  const { t } = useLang();
  const steps = [
    { icon: ClipboardPaste, title: t("step1"), desc: t("step1_d") },
    { icon: ScanSearch, title: t("step2"), desc: t("step2_d") },
    { icon: Network, title: t("step3"), desc: t("step3_d") },
    { icon: FileText, title: t("step4"), desc: t("step4_d") },
  ];
  return (
    <section id="how" className="scroll-mt-20 border-t">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <motion.div {...fade} className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight">{t("how_title")}</h2>
          <p className="mt-2 text-muted-foreground">{t("how_sub")}</p>
        </motion.div>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <motion.li key={s.title} {...fade} transition={{ ...fade.transition, delay: i * 0.06 }} className="relative rounded-2xl border bg-card p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums">{i + 1}</span>
                <s.icon className="size-5 text-brand-cyan" aria-hidden />
              </div>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function About() {
  const { t } = useLang();
  return (
    <section id="about" className="scroll-mt-20 border-t bg-card/40">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1fr]">
        <motion.div {...fade}>
          <h2 className="text-3xl font-bold tracking-tight">{t("about_title")}</h2>
          <p className="mt-4 text-muted-foreground">{t(site.descriptionKey)}</p>
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <GraduationCap className="size-4 text-brand-cyan" aria-hidden />
              <dt className="sr-only">{t("about_institution")}</dt>
              <dd>{t(site.institutionKey)}</dd>
            </div>
            <div className="flex items-center gap-3">
              <FileText className="size-4 text-brand-cyan" aria-hidden />
              <dd>{t(site.courseKey)}</dd>
            </div>
          </dl>
        </motion.div>
        <motion.div {...fade} className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border bg-card p-6 shadow-soft sm:col-span-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Users className="size-4 text-brand-cyan" aria-hidden /> {t("about_team")}
            </div>
            <ul className="mt-4 grid gap-3 sm:grid-cols-3">
              {site.team.map((m) => (
                <li key={m.id} className="rounded-xl bg-muted/70 p-3">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-xs text-muted-foreground">{t(m.roleKey)}</div>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">{m.id}</div>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border bg-card p-6 shadow-soft sm:col-span-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <GraduationCap className="size-4 text-brand-cyan" aria-hidden /> {t("about_faculty")}
            </div>
            <div className="mt-3 font-medium">{site.faculty.name}</div>
            <div className="text-sm text-muted-foreground">{t(site.faculty.titleKey)}</div>
            <div className="text-sm text-muted-foreground">{t(site.faculty.departmentKey)}</div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function Footer() {
  const { t } = useLang();
  const cols = [
    { title: t("footer_product"), links: [{ href: "/analyze", label: t("nav_analyze") }, { href: "/history", label: t("nav_history") }, { href: "/metrics", label: t("nav_metrics") }] },
    { title: t("footer_project"), links: [{ href: "#features", label: t("nav_features") }, { href: "#how", label: t("nav_how") }, { href: "#about", label: t("nav_about") }] },
    { title: t("footer_resources"), links: [{ href: `${API_URL}/docs`, label: t("footer_api_docs") }, ...(site.github ? [{ href: site.github, label: "GitHub" }] : [])] },
  ];
  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">{t("brand_tagline")}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h3 className="text-sm font-semibold">{c.title}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {c.links.map((l) => (
                <li key={l.href}>
                  {l.href.startsWith("/") ? (
                    <Link href={l.href} className="text-muted-foreground hover:text-foreground">{l.label}</Link>
                  ) : (
                    <a href={l.href} className="text-muted-foreground hover:text-foreground" {...(l.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
                      {l.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <span>© 2026 SENTRIX · {t(site.institutionKey)}</span>
          <span>{t("footer_rights")}</span>
        </div>
      </div>
    </footer>
  );
}

export function Landing() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Hero />
        <Features />
        <How />
        <About />
      </main>
      <Footer />
    </div>
  );
}
