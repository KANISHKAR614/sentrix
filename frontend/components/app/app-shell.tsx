"use client";

import { BarChart3, History, Info, Menu, PanelLeftClose, PanelLeftOpen, ScanSearch, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLang } from "@/components/lang";
import { Logo, LogoMark } from "@/components/logo";
import { LangSelect } from "@/components/lang-select";
import { ThemeToggle } from "@/components/toggles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const NAV: { href: string; key: TKey; icon: LucideIcon }[] = [
  { href: "/analyze", key: "nav_analyze", icon: ScanSearch },
  { href: "/history", key: "nav_history", icon: History },
  { href: "/metrics", key: "nav_metrics", icon: BarChart3 },
  { href: "/#about", key: "nav_about", icon: Info },
];
const COLLAPSE_KEY = "sentrix-sidebar-collapsed";

function NavLinks({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { t } = useLang();
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label={t("aria_nav_app")}>
      {NAV.map((item) => {
        const active = path === item.href;
        const link = (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
          >
            <item.icon className="size-4 shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{t(item.key)}</span> : <span className="min-w-0 break-words">{t(item.key)}</span>}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{t(item.key)}</TooltipContent>
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only preference
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const current = NAV.find((n) => n.href === path);

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-sidebar p-3 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-64",
        )}
      >
        <div className={cn("flex h-12 items-center", collapsed ? "justify-center" : "px-2")}>
          {collapsed ? (
            <Link href="/" aria-label="SENTRIX">
              <LogoMark />
            </Link>
          ) : (
            <Logo />
          )}
        </div>
        <div className="mt-6 flex-1">
          <NavLinks collapsed={collapsed} />
        </div>
        <Button variant="ghost" className={cn("h-auto min-h-10 rounded-xl text-muted-foreground", collapsed ? "w-full px-0" : "justify-start whitespace-normal px-3 py-2 text-left")} onClick={toggle} aria-label={t("toggle_sidebar")} aria-expanded={!collapsed}>
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && <span>{t("toggle_sidebar")}</span>}
        </Button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-9 rounded-full lg:hidden" aria-label={t("open_menu")}>
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-3" closeLabel={t("close")}>
              <SheetHeader className="px-2">
                <SheetTitle asChild>
                  <div>
                    <Logo />
                  </div>
                </SheetTitle>
              </SheetHeader>
              <NavLinks onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <h1 className="truncate text-base font-semibold sm:text-lg">{current ? t(current.key) : "SENTRIX"}</h1>
          <div className="ml-auto flex items-center gap-2">
            <LangSelect />
            <ThemeToggle />
          </div>
        </header>
        <main id="content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
