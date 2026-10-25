"use client";

import { ArrowRight, BadgePercent, KeyRound, Landmark, Link2Off, PhoneCall, ScanSearch, Truck, HandCoins, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useLang } from "@/components/lang";
import { PageHeader } from "@/components/site/pages";
import { Button } from "@/components/ui/button";
import type { TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TIPS: { icon: LucideIcon; title: TKey; desc: TKey; urgent?: boolean }[] = [
  { icon: KeyRound, title: "tip1_t", desc: "tip1_d" },
  { icon: Link2Off, title: "tip2_t", desc: "tip2_d" },
  { icon: Landmark, title: "tip3_t", desc: "tip3_d" },
  { icon: HandCoins, title: "tip4_t", desc: "tip4_d" },
  { icon: Truck, title: "tip5_t", desc: "tip5_d" },
  { icon: BadgePercent, title: "tip6_t", desc: "tip6_d" },
  { icon: PhoneCall, title: "tip7_t", desc: "tip7_d", urgent: true },
  { icon: ScanSearch, title: "tip8_t", desc: "tip8_d" },
];

/** /safety-tips: eight picture cards in plain words. */
export function SafetyPage() {
  const { t } = useLang();
  return (
    <div className="space-y-10">
      <PageHeader title="safety_title" sub="safety_sub" />
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {TIPS.map((tip, i) => (
          <li key={tip.title} className={cn("animate-fade-up flex min-w-0 flex-col rounded-2xl border bg-card p-5 shadow-soft", tip.urgent && "border-scam/50")} style={{ animationDelay: `${i * 40}ms` }}>
            <span className={cn("grid size-14 place-items-center rounded-2xl", tip.urgent ? "bg-scam-soft text-scam" : "bg-accent text-brand-cyan")}>
              <tip.icon className="size-8" aria-hidden />
            </span>
            <h2 className="mt-4 text-lg leading-snug font-semibold">{t(tip.title)}</h2>
            <p className="mt-1.5 text-base text-muted-foreground">{t(tip.desc)}</p>
            {tip.urgent && (
              <Button asChild className="mt-4 h-12 rounded-xl text-base font-semibold">
                <a href="tel:1930"><PhoneCall aria-hidden /> {t("safety_call")}</a>
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button asChild className="h-auto min-h-14 w-full max-w-full rounded-xl px-6 py-2 text-lg font-semibold whitespace-normal sm:w-auto">
        <Link href="/analyze">{t("safety_cta")} <ArrowRight aria-hidden /></Link>
      </Button>
    </div>
  );
}
