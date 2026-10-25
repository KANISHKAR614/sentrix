"use client";

import { AlertOctagon, AlertTriangle, ArrowUpRight, History, ScanSearch, Search, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { EmptyState, StatTile, VerdictBadge, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Verdict } from "@/lib/api";
import { HISTORY_EVENT, type HistoryItem, clearHistory, isShoppingItem, loadHistory, openInAnalyze, removeFromHistory } from "@/lib/history";
import type { TKey } from "@/lib/i18n";
import { NATIVE_NAME, isLang } from "@/lib/locales";
import { verdictText } from "@/lib/render";
import { cn } from "@/lib/utils";

// stable snapshot cache for useSyncExternalStore
let cacheRaw = "";
let cacheVal: HistoryItem[] = [];
const EMPTY: HistoryItem[] = [];
function snapshot(): HistoryItem[] {
  let raw = "";
  try {
    raw = window.localStorage.getItem("sentrix-history-v1") ?? "";
  } catch {
    return EMPTY;
  }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cacheVal = loadHistory();
  }
  return cacheVal;
}
function subscribe(cb: () => void) {
  window.addEventListener(HISTORY_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(HISTORY_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** a shopping verdict shown on the same three-step scale as messages */
const SHOP_TO_VERDICT = { fake: "scam", careful: "suspicious", ok: "safe" } as const;
const itemVerdict = (i: HistoryItem): Verdict => (isShoppingItem(i) ? SHOP_TO_VERDICT[i.result.verdict] : i.verdict);
const itemText = (i: HistoryItem) => (isShoppingItem(i) ? i.masked_text : i.report.masked_text);
const itemProb = (i: HistoryItem) => (isShoppingItem(i) ? i.result.score / 100 : i.probability);
const itemLang = (i: HistoryItem) => (isShoppingItem(i) ? null : i.detected_language ?? null);
const when = (s: string) => s.replace("T", " ").slice(0, 16);

type Filter = "all" | Verdict | "shopping";
const FILTERS: { id: Filter; key: TKey }[] = [
  { id: "all", key: "hi_all" },
  { id: "scam", key: "verdict_scam" },
  { id: "suspicious", key: "verdict_suspicious" },
  { id: "safe", key: "verdict_safe" },
  { id: "shopping", key: "check_shopping" },
];

function ConfirmDelete({ onConfirm, trigger, title, body }: { onConfirm: () => void; trigger: React.ReactNode; title: string; body: string }) {
  const { t } = useLang();
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline" className="h-10 rounded-xl">{t("hi_cancel")}</Button></DialogClose>
          <DialogClose asChild><Button variant="destructive" className="h-10 rounded-xl" onClick={onConfirm}><Trash2 /> {t("hi_delete")}</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemBadge({ i }: { i: HistoryItem }) {
  const { t } = useLang();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <VerdictBadge verdict={itemVerdict(i)} />
      {isShoppingItem(i) && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-caption font-medium"><ShoppingBag className="size-3" aria-hidden /> {t("check_shopping")}</span>
      )}
    </span>
  );
}

export function HistoryView() {
  const { t } = useLang();
  const router = useRouter();
  const items = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const counts = useMemo(() => {
    const c = { scam: 0, suspicious: 0, safe: 0 } as Record<Verdict, number>;
    for (const i of items) c[itemVerdict(i)] += 1;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (filter === "shopping" ? !isShoppingItem(i) : filter !== "all" && itemVerdict(i) !== filter) return false;
      return !q || itemText(i).toLowerCase().includes(q);
    });
  }, [items, query, filter]);

  const open = (i: HistoryItem) => router.push(openInAnalyze(i));
  const del = (i: HistoryItem) => {
    removeFromHistory(i.id);
    toast.success(t("hi_deleted"));
  };
  const verdictLabel = (i: HistoryItem) => (isShoppingItem(i) ? t(`sh_verdict_${i.result.verdict}` as TKey) : verdictText(t, i.verdict));
  const langLabel = (i: HistoryItem) => {
    const l = itemLang(i);
    return l && isLang(l) ? NATIVE_NAME[l] : "–";
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[2rem] leading-[2.5rem] font-semibold tracking-[-0.02em] sm:text-h1">{t("history_title")}</h1>
          <p className="mt-2 text-body text-muted-foreground">{t("history_sub")}</p>
        </div>
        <ConfirmDelete onConfirm={() => { clearHistory(); toast.success(t("history_cleared")); }} title={t("hi_clear_title")} body={t("hi_clear_body")}
          trigger={<Button variant="outline" className="h-10 rounded-xl px-4" disabled={!items.length}><Trash2 /> {t("history_clear")}</Button>} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={t("stat_total")} value={items.length} icon={History} />
        <StatTile label={t("stat_scams")} value={counts.scam} icon={AlertOctagon} tone="scam" />
        <StatTile label={t("stat_suspicious")} value={counts.suspicious} icon={AlertTriangle} tone="warn" />
        <StatTile label={t("stat_safe")} value={counts.safe} icon={ShieldCheck} tone="safe" />
      </div>

      {items.length === 0 ? (
        <EmptyState icon={History} title={t("history_empty")} subtitle={t("history_empty_sub")}>
          <Button asChild className="mt-2 h-10 rounded-xl px-4">
            <Link href="/analyze"><ScanSearch /> {t("cta_analyze")}</Link>
          </Button>
        </EmptyState>
      ) : (
        <section className="rounded-2xl border bg-card shadow-soft">
          <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center md:justify-between">
            <label className="relative block md:w-80">
              <span className="sr-only">{t("hi_search")}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("hi_search")} type="search"
                className="h-10 w-full rounded-xl border bg-background pl-9 pr-3 text-small outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30" />
            </label>
            <div role="radiogroup" aria-label={t("hi_filter")} className="flex flex-wrap gap-1">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
                  className={cn("min-h-9 rounded-lg px-3 text-small font-medium transition-colors duration-150", filter === f.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
                  {t(f.key)}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="p-8 text-center text-small text-muted-foreground">{t("hi_no_match")}</p>
          ) : (
            <>
              {/* desktop: table */}
              <div className="hidden xl:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">{t("hi_col_time")}</TableHead>
                      <TableHead>{t("hi_col_text")}</TableHead>
                      <TableHead>{t("hi_col_lang")}</TableHead>
                      <TableHead>{t("hi_col_verdict")}</TableHead>
                      <TableHead className="text-right">{t("hi_col_risk")}</TableHead>
                      <TableHead className="pr-4 text-right"><span className="sr-only">{t("hi_col_actions")}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((i) => (
                      <TableRow key={i.id}>
                        <TableCell className="whitespace-nowrap pl-4 text-small text-muted-foreground tabular-nums">{when(i.created_at)}</TableCell>
                        <TableCell className="max-w-md"><p className="truncate text-small">{itemText(i)}</p></TableCell>
                        <TableCell className="text-small">{langLabel(i)}</TableCell>
                        <TableCell><ItemBadge i={i} /></TableCell>
                        <TableCell className="text-right text-small tabular-nums">{pct(itemProb(i))}</TableCell>
                        <TableCell className="pr-4 text-right">
                          <span className="inline-flex gap-1">
                            <Button variant="ghost" className="h-9 rounded-lg px-3" onClick={() => open(i)}>{t("open")} <ArrowUpRight /></Button>
                            <ConfirmDelete onConfirm={() => del(i)} title={t("hi_delete_title")} body={t("hi_delete_body")}
                              trigger={<Button variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground" aria-label={t("hi_delete")}><Trash2 className="size-4" /></Button>} />
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {/* phones: cards */}
              <ul className="divide-y xl:hidden">
                {shown.map((i) => (
                  <li key={i.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <ItemBadge i={i} />
                      <span className="text-caption text-subtle tabular-nums">{when(i.created_at)}</span>
                    </div>
                    <p className="line-clamp-2 break-words text-small">{itemText(i)}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-caption text-muted-foreground">{langLabel(i)} · {verdictLabel(i)} · {pct(itemProb(i))}</span>
                      <span className="flex gap-1">
                        <Button variant="ghost" className="h-9 rounded-lg px-3" onClick={() => open(i)}>{t("open")} <ArrowUpRight /></Button>
                        <ConfirmDelete onConfirm={() => del(i)} title={t("hi_delete_title")} body={t("hi_delete_body")}
                          trigger={<Button variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground" aria-label={t("hi_delete")}><Trash2 className="size-4" /></Button>} />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
