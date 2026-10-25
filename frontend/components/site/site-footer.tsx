"use client";

import { GitBranch as Github } from "lucide-react";
import Link from "next/link";
import { useLang } from "@/components/lang";
import { Logo } from "@/components/logo";
import { NAV } from "@/components/site/nav";
import { API_URL } from "@/lib/api";
import { site } from "@/lib/site";

/** One-line footer (home). */
export function MiniFooter() {
  const { t } = useLang();
  return (
    <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-6 py-4 text-caption text-subtle lg:px-8">
      <span>© {site.year} {site.author.name} · {t("footer_project_line")}</span>
      <span className="flex gap-4">
        <Link href="/about" className="hover:text-foreground">{t("nav_about")}</Link>
        <Link href="/metrics" className="hover:text-foreground">{t("nav_metrics")}</Link>
      </span>
    </footer>
  );
}

/** Full footer: logo, description, links, project line, GitHub, ©. */
export function SiteFooter() {
  const { t } = useLang();
  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 md:grid-cols-12 lg:px-8">
        <div className="md:col-span-5">
          <Logo />
          <p className="mt-3 max-w-sm text-small text-muted-foreground">{t(site.descriptionKey)}</p>
          <p className="mt-4 text-small text-muted-foreground">{t("footer_project_line")}</p>
        </div>
        <nav className="grid grid-cols-2 gap-x-8 gap-y-2 text-small md:col-span-4" aria-label={t("footer_links")}>
          {NAV.map((l) => (
            <Link key={l.href} href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">{t(l.key)}</Link>
          ))}
          <Link href="/languages" className="text-muted-foreground transition-colors hover:text-foreground">{t("nav_languages")}</Link>
        </nav>
        <div className="space-y-2 text-small md:col-span-3">
          <a href={`${API_URL}/docs`} className="block text-muted-foreground hover:text-foreground">{t("footer_api_docs")}</a>
          {site.github ? (
            <a href={site.github} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
              <Github className="size-4" aria-hidden /> GitHub
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-subtle"><Github className="size-4" aria-hidden /> {t("footer_github_soon")}</span>
          )}
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-6 py-5 text-caption text-subtle lg:px-8">
          <span>© {site.year} {site.author.name}</span>
          <span>{t("footer_rights")}</span>
        </div>
      </div>
    </footer>
  );
}
