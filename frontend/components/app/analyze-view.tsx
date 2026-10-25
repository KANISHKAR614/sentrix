"use client";

import { useMutation } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { MessageSquareText, ScanSearch, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { InputCard, type Mode } from "@/components/analyze/input-card";
import { ReportCard } from "@/components/analyze/report-card";
import { ShoppingCard } from "@/components/analyze/shopping-card";
import { EvidenceList, PageNotice, TamilNotice, TranslationPanel, UrlBreakdown, VerdictCard } from "@/components/analyze/result-panels";
import { ThreatGraph } from "@/components/analyze/threat-graph";
import { EmptyState } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type AnalyzeResult, type ShoppingResult, analyze, shoppingCheck } from "@/lib/api";
import { cn } from "@/lib/utils";
import { saveToHistory } from "@/lib/history";
import { apiErrorText } from "@/lib/render";

const OPEN_KEY = "sentrix-open-result";

function ResultSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2" aria-busy="true">
      <div className="space-y-6">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
      <div className="space-y-6">
        <Skeleton className="h-[540px] rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export function AnalyzeView() {
  const { t, lang } = useLang();
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [last, setLast] = useState<{ text: string; mode: Mode; sender: string } | null>(null);

  // a history item opened from /history
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(OPEN_KEY);
      if (raw) {
        window.sessionStorage.removeItem(OPEN_KEY);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a browser-only hand-off
        setResult(JSON.parse(raw));
      }
    } catch {
      /* ignore */
    }
  }, []);

  const [check, setCheck] = useState<"message" | "shopping">("message");
  const [shop, setShop] = useState<ShoppingResult | null>(null);
  const onError = (e: Error) => {
    if (e instanceof ApiError) toast.error(apiErrorText(t, e.body, lang));
    else toast.error(t("err_network"));
  };
  // Shopping Scam Check: in memory only, never saved to History
  const sm = useMutation({
    mutationFn: ({ text, mode }: { text: string; mode: Mode }) =>
      mode === "url" ? shoppingCheck("", text) : shoppingCheck(text),
    onSuccess: (r) => {
      setShop(r);
      setResult(null);
    },
    onError,
  });

  const m = useMutation({
    mutationFn: ({ text, mode, sender, asMessage }: { text: string; mode: Mode; sender: string; asMessage?: boolean }) =>
      analyze(text, mode === "url" ? "url" : "auto", sender, asMessage),
    onSuccess: (r) => {
      setResult(r);
      setShop(null);
      saveToHistory(r);
    },
    onError,
  });
  const pending = m.isPending || sm.isPending;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t("analyze_title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("analyze_sub")}</p>
      </div>
      <div role="radiogroup" aria-label={t("check_kind")} className="inline-flex flex-wrap gap-1 rounded-xl border bg-card p-1">
        {([["message", MessageSquareText, "check_message"], ["shopping", ShoppingBag, "check_shopping"]] as const).map(([k, Icon, label]) => (
          <button key={k} type="button" role="radio" aria-checked={check === k} onClick={() => setCheck(k)}
            className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
              check === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
            <Icon className="size-4" aria-hidden />
            {t(label)}
          </button>
        ))}
      </div>
      <InputCard pending={pending} onSubmit={(text, mode, sender) => {
        setLast({ text, mode, sender });
        if (check === "shopping") sm.mutate({ text, mode });
        else m.mutate({ text, mode, sender });
      }} />
      {pending ? (
        <ResultSkeleton />
      ) : shop ? (
        <motion.div key={`shop-${shop.score}-${shop.price}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="max-w-3xl">
          <ShoppingCard r={shop} />
        </motion.div>
      ) : m.isPending ? (
        <ResultSkeleton />
      ) : result ? (
        <motion.div key={result.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="grid items-start gap-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <PageNotice r={result} pending={m.isPending} onAnalyseAnyway={() => last && m.mutate({ ...last, asMessage: true })}
              onCheckOffer={last ? () => sm.mutate({ text: last.text, mode: last.mode }) : undefined} />
            {!(result.page_detected && !result.page_detected.message_analyzed) && <VerdictCard r={result} />}
            <TranslationPanel r={result} />
            <TamilNotice r={result} />
            <EvidenceList r={result} />
            <UrlBreakdown r={result} />
          </div>
          <div className="min-w-0 space-y-6">
            <ThreatGraph r={result} />
            <ReportCard r={result} />
          </div>
        </motion.div>
      ) : (
        <EmptyState icon={ScanSearch} title={t("empty_title")} subtitle={t("empty_sub")} />
      )}
    </div>
  );
}

export function openInAnalyze(r: AnalyzeResult) {
  try {
    window.sessionStorage.setItem(OPEN_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}
