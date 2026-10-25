"use client";

import { ArrowLeft, SearchX } from "lucide-react";
import Link from "next/link";
import { useLang } from "@/components/lang";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { Button } from "@/components/ui/button";

export function NotFound() {
  const { t } = useLang();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main id="content" className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <SearchX className="size-10 text-brand-cyan" aria-hidden />
        <p className="mt-6 text-caption font-medium uppercase tracking-wider text-subtle">404</p>
        <h1 className="mt-2 text-[2rem] leading-[2.5rem] font-semibold tracking-[-0.02em] sm:text-h1">{t("nf_title")}</h1>
        <p className="mt-3 text-body text-muted-foreground">{t("nf_sub")}</p>
        <Button asChild className="mt-8 h-11 rounded-xl px-5">
          <Link href="/"><ArrowLeft /> {t("nf_home")}</Link>
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}
