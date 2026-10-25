"use client";

import { ArrowRight, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useLang } from "@/components/lang";
import { LangSelect } from "@/components/lang-select";
import { Logo } from "@/components/logo";
import { NAV } from "@/components/site/nav";
import { ThemeToggle } from "@/components/toggles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

function useActive() {
  const path = usePathname();
  const sp = useSearchParams();
  const shopping = sp.get("mode") === "shopping";
  return (href: string) => {
    if (href === "/analyze?mode=shopping") return path === "/analyze" && shopping;
    if (href === "/analyze") return path === "/analyze" && !shopping;
    return path === href;
  };
}

function NavLinks({ vertical, onNavigate }: { vertical?: boolean; onNavigate?: () => void }) {
  const { t } = useLang();
  const active = useActive();
  return (
    <>
      {NAV.map((l) => {
        const on = active(l.href);
        return (
          <Link key={l.href} href={l.href} onClick={onNavigate} aria-current={on ? "page" : undefined}
            className={cn(
              "rounded-lg text-sm font-medium transition-colors duration-150",
              vertical ? "px-3 py-2.5 text-base hover:bg-muted" : "px-2.5 py-2 hover:text-foreground",
              on ? "text-foreground" : "text-muted-foreground",
              on && !vertical && "bg-muted",
            )}>
            {t(l.key)}
          </Link>
        );
      })}
    </>
  );
}

/** Sticky 64px navbar, blurred; the bottom border appears once the page is scrolled. */
export function SiteHeader() {
  const { t } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={cn("sticky top-0 z-40 h-16 border-b bg-background/75 backdrop-blur-md transition-colors duration-200",
      scrolled ? "border-border" : "border-transparent")}>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">
        {t("skip_to_content")}
      </a>
      <div className="mx-auto flex h-full max-w-7xl items-center gap-4 px-6 lg:px-8">
        <Logo />
        <nav className="ml-4 hidden items-center gap-0.5 xl:flex" aria-label={t("aria_nav_main")}>
          <Suspense><NavLinks /></Suspense>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LangSelect className="hidden sm:inline-flex" />
          <ThemeToggle />
          <Button asChild className="hidden h-9 rounded-full px-4 sm:inline-flex">
            <Link href="/analyze">
              {t("nav_try")} <ArrowRight />
            </Link>
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-9 rounded-full xl:hidden" aria-label={t("open_menu")}>
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-80 max-w-[85vw]" closeLabel={t("close")}>
              <SheetHeader>
                <SheetTitle asChild><div><Logo /></div></SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label={t("aria_nav_mobile")}>
                <Suspense><NavLinks vertical onNavigate={() => setOpen(false)} /></Suspense>
                <LangSelect className="mt-4 self-start" align="start" />
                <Button asChild className="mt-4 h-11 rounded-full">
                  <Link href="/analyze" onClick={() => setOpen(false)}>{t("nav_try")}</Link>
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
