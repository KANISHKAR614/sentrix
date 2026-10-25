"use client";

import { GitBranch as Github, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useLang } from "@/components/lang";
import { LangSelect } from "@/components/lang-select";
import { Logo, LogoMark } from "@/components/logo";
import { HelpDialog } from "@/components/shell/help-dialog";
import { NAV } from "@/components/site/nav";
import { ThemeToggle } from "@/components/toggles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "sentrix-sidebar-collapsed";

function isActive(path: string, shopping: boolean, href: string) {
  if (href === "/analyze?mode=shopping") return path === "/analyze" && shopping;
  if (href === "/analyze") return path === "/analyze" && !shopping;
  return path === href;
}

function NavItems({ shopping, collapsed, big, onNavigate }: { shopping: boolean; collapsed?: boolean; big?: boolean; onNavigate?: () => void }) {
  const { t } = useLang();
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label={t("aria_nav_app")}>
      {NAV.map((item) => {
        const active = isActive(path, shopping, item.href);
        const link = (
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
              big ? "min-h-12 text-base" : "min-h-11",
              active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
          >
            <item.icon className="size-5 shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{t(item.key)}</span> : <span className="min-w-0 break-words">{t(item.key)}</span>}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{t(item.key)}</TooltipContent>
          </Tooltip>
        ) : (
          <div key={item.href}>{link}</div>
        );
      })}
    </nav>
  );
}

/** The "?mode=shopping" part of the address decides which of the two /analyze items is lit; it needs Suspense. */
function NavByMode(props: { collapsed?: boolean; big?: boolean; onNavigate?: () => void }) {
  const shopping = useSearchParams().get("mode") === "shopping";
  return <NavItems shopping={shopping} {...props} />;
}
function Items(props: { collapsed?: boolean; big?: boolean; onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavItems shopping={false} {...props} />}>
      <NavByMode {...props} />
    </Suspense>
  );
}

function PageTitle({ shopping }: { shopping: boolean }) {
  const { t } = useLang();
  const path = usePathname();
  const item = NAV.find((n) => isActive(path, shopping, n.href));
  return <span className="min-w-0 truncate text-base font-semibold sm:text-lg">{item ? t(item.key) : "SENTRIX"}</span>;
}
function TitleByMode() {
  return <PageTitle shopping={useSearchParams().get("mode") === "shopping"} />;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only preference
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage blocked: keep it open */
    }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });

  return (
    <div className="flex min-h-svh">
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 flex-col border-r bg-sidebar p-3 transition-[width] duration-200 xl:flex", collapsed ? "w-[72px]" : "w-64")}>
        <div className={cn("flex h-12 items-center", collapsed ? "justify-center" : "px-2")}>
          {collapsed ? <Link href="/" aria-label="SENTRIX"><LogoMark /></Link> : <Logo />}
        </div>
        <div className="mt-6 flex-1 overflow-y-auto">
          <Items collapsed={collapsed} />
        </div>
        <Button variant="ghost" className={cn("h-auto min-h-11 rounded-xl text-muted-foreground", collapsed ? "w-full px-0" : "justify-start whitespace-normal px-3 py-2 text-left")}
          onClick={toggle} aria-label={t(collapsed ? "expand_sidebar" : "toggle_sidebar")} aria-expanded={!collapsed}>
          {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          {!collapsed && <span>{t("toggle_sidebar")}</span>}
        </Button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
          <Sheet open={drawer} onOpenChange={setDrawer}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-10 shrink-0 rounded-full xl:hidden" aria-label={t("open_menu")}>
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 max-w-[85vw] p-3" closeLabel={t("close")}>
              <SheetHeader className="px-2">
                <SheetTitle asChild><div><Logo /></div></SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto">
                <Items big onNavigate={() => setDrawer(false)} />
              </div>
            </SheetContent>
          </Sheet>
          <Suspense fallback={<PageTitle shopping={false} />}>
            <TitleByMode />
          </Suspense>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <LangSelect className="h-10" />
            <ThemeToggle className="size-10" />
            <HelpDialog />
          </div>
        </header>
        <main id="content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          {children}
        </main>
        <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-4 py-4 text-caption text-subtle sm:px-6 lg:px-8">
          <span>© {site.year} {site.author.name} · {t("footer_project_line")}</span>
          <span className="flex flex-wrap items-center gap-x-4">
            <span>{t("footer_rights")}</span>
            {!site.github && <span className="inline-flex items-center gap-1"><Github className="size-3.5" aria-hidden /> {t("footer_github_soon")}</span>}
          </span>
        </footer>
      </div>
    </div>
  );
}
