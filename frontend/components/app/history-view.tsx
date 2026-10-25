"use client";

import { AlertOctagon, AlertTriangle, ArrowUpRight, History, ScanSearch, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { EmptyState, SectionCard, StatTile, VerdictBadge, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import type { Verdict } from "@/lib/api";
import { HISTORY_EVENT, type HistoryItem, clearHistory, isShoppingItem, loadHistory, openInAnalyze } from "@/lib/history";
import { evidenceLabel, verdictText } from "@/lib/render";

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

const VERDICT_COLORS: Record<Verdict, string> = { scam: "var(--scam)", suspicious: "var(--warn)", safe: "var(--safe)" };

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { name?: string; value?: number; payload?: { label?: string } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="font-medium">{p.payload?.label ?? p.name}</div>
      <div className="tabular-nums text-muted-foreground">{p.value}</div>
    </div>
  );
}

export function HistoryView() {
  const { t } = useLang();
  const router = useRouter();
  const items = useSyncExternalStore(subscribe, snapshot, () => EMPTY);

  const counts = useMemo(() => {
    const c = { scam: 0, suspicious: 0, safe: 0 } as Record<Verdict, number>;
    for (const i of items) c[itemVerdict(i)] += 1;
    return c;
  }, [items]);

  const evidenceData = useMemo(() => {
    const m = new Map<string, { label: string; count: number }>();
    for (const i of items)
      for (const e of isShoppingItem(i) ? [] : i.evidence) {
        const cur = m.get(e.kind) ?? { label: evidenceLabel(t, e), count: 0 };
        cur.count += 1;
        m.set(e.kind, cur);
      }
    return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [items, t]);

  const donut = (["scam", "suspicious", "safe"] as Verdict[]).map((v) => ({
    key: v,
    label: t(v === "scam" ? "verdict_scam" : v === "suspicious" ? "verdict_suspicious" : "verdict_safe"),
    value: counts[v],
  }));

  const open = (i: HistoryItem) => router.push(openInAnalyze(i));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t("history_title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("history_sub")}</p>
        </div>
        <Button
          variant="outline"
          className="h-10 rounded-xl px-4"
          disabled={!items.length}
          onClick={() => {
            clearHistory();
            toast.success(t("history_cleared"));
          }}
        >
          <Trash2 /> {t("history_clear")}
        </Button>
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
            <Link href="/analyze">
              <ScanSearch /> {t("cta_analyze")}
            </Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <SectionCard title={t("chart_verdicts")}>
              <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto]">
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donut} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
                        {donut.map((d) => (
                          <Cell key={d.key} fill={VERDICT_COLORS[d.key]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-2 text-sm">
                  {donut.map((d) => (
                    <li key={d.key} className="flex items-center gap-2">
                      <span className="size-3 rounded-sm" style={{ background: VERDICT_COLORS[d.key] }} aria-hidden />
                      <span>{d.label}</span>
                      <span className="ml-auto pl-4 font-semibold tabular-nums">{d.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </SectionCard>
            <SectionCard title={t("chart_top_evidence")}>
              <div style={{ height: Math.max(160, evidenceData.length * 34 + 40) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={evidenceData} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
                    <CartesianGrid horizontal={false} stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={180}
                      interval={0}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)", width: 600 }}
                      tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
                    <Bar dataKey="count" name={t("count")} fill="var(--chart-1)" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>
          </div>

          <SectionCard title={t("history_title")}>
            <ul className="divide-y">
              {items.map((i) => (
                <li key={i.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <VerdictBadge verdict={itemVerdict(i)} className="self-start sm:self-center" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {isShoppingItem(i) && <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-xs font-medium">{t("check_shopping")}</span>}
                      {itemText(i)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {i.created_at.replace("T", " ").slice(0, 16)} · {pct(itemProb(i))} · {isShoppingItem(i) ? t(`sh_verdict_${i.result.verdict}`) : verdictText(t, i.verdict)}
                    </p>
                  </div>
                  <Button variant="ghost" className="h-9 self-start rounded-lg px-3 sm:self-center" onClick={() => open(i)}>
                    {t("open")} <ArrowUpRight />
                  </Button>
                </li>
              ))}
            </ul>
          </SectionCard>
        </>
      )}
    </div>
  );
}
