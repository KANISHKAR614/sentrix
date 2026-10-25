"use client";

import { EyeOff, Languages, Lightbulb } from "lucide-react";
import { AnalyzeView } from "@/components/app/analyze-view";
import { useLang } from "@/components/lang";
import { Wordmark } from "@/components/logo";
import { MiniFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

/** Home = one screen: wordmark, tagline, the analyser itself, a trust line and a one-line footer. */
export function Home() {
  const { t } = useLang();
  const trust = [
    { icon: Lightbulb, label: t("trust_explainable") },
    { icon: Languages, label: t("trust_languages") },
    { icon: EyeOff, label: t("trust_nothing_stored") },
  ];
  return (
    <div className="bg-hero-glow flex min-h-screen flex-col">
      <SiteHeader />
      <main id="content" className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-4">
        <div className="text-center">
          <h1 className="text-[2.75rem] leading-[3rem] font-semibold tracking-[-0.02em] sm:text-display">
            <Wordmark />
          </h1>
          <p className="mt-3 text-body text-muted-foreground sm:text-h3 sm:font-normal">{t("hero_tagline")}</p>
        </div>
        <div className="mt-6">
          <AnalyzeView variant="home" />
        </div>
        <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-small text-muted-foreground" aria-label={t("trust_label")}>
          {trust.map((x) => (
            <li key={x.label} className="inline-flex items-center gap-1.5">
              <x.icon className="size-4 text-brand-cyan" aria-hidden /> {x.label}
            </li>
          ))}
        </ul>
      </main>
      <MiniFooter />
    </div>
  );
}
