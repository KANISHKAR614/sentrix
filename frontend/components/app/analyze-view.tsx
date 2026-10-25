"use client";

import { useMutation } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRightLeft, MessageSquareText, ScanSearch, ShoppingBag } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { type CheckKind, InputCard, type Mode, type Seed } from "@/components/analyze/input-card";
import { FeedbackDialog } from "@/components/analyze/feedback-dialog";
import { ReportCard } from "@/components/analyze/report-card";
import { SimpleCard } from "@/components/analyze/simple-card";
import { EvidenceList, PageNotice, TamilNotice, TranslationPanel, UrlBreakdown, VerdictCard } from "@/components/analyze/result-panels";
import { ShoppingOutcome } from "@/components/analyze/shopping-card";
import { ThreatGraph } from "@/components/analyze/threat-graph";
import { EmptyState } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type AnalyzeResult, type ShoppingResult, analyze, shoppingCheck } from "@/lib/api";
import { type HistoryItem, clearOpenItem, isShoppingItem, peekOpenItem, saveToHistory, shoppingItem } from "@/lib/history";
import type { TKey } from "@/lib/i18n";
import { apiErrorText } from "@/lib/render";
import { simpleMessage } from "@/lib/simple";
import { cn } from "@/lib/utils";

function ResultSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2" aria-busy="true">
      <div className="space-y-6">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
      <div className="space-y-6">
        <Skeleton className="h-[420px] rounded-2xl" />
      </div>
    </div>
  );
}

/** Scroll a freshly arrived result into view (instantly when the user prefers reduced motion). */
function useScrollIntoView<T>(value: T | null, ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (value && enabled) ref.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [value, ref, enabled, reduce]);
}

/** After Clear: back to the input, focus in it (the drop zone's button when a file tab is open). */
function focusInput(kind: CheckKind) {
  const root = document.querySelector<HTMLElement>(`[data-check="${kind}"]`);
  const el = document.getElementById(`sx-${kind}-input`) ?? root?.querySelector<HTMLElement>("input,textarea,[role=tab]");
  root?.scrollIntoView({ block: "start" });
  el?.focus();
}

function useApiError() {
  const { t, lang } = useLang();
  return useCallback(
    (e: Error) => {
      if (e instanceof ApiError) toast.error(apiErrorText(t, e.body, lang));
      else toast.error(t("err_network"));
    },
    [t, lang],
  );
}

const MSG_TONE = { scam: "danger", suspicious: "warning", safe: "success" } as const;

/** the plain-language card; everything shown before Phase 4 sits under "Show technical details" */
function MessageSimple({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  return (
    <SimpleCard
      testId="message-simple"
      simple={simpleMessage(r)}
      tone={MSG_TONE[r.verdict]}
      note={r.translated && r.detected_language ? (
        <p className="text-sm text-muted-foreground">{t("simple_translated", { lang: t(`lang_name_${r.detected_language}` as TKey) })}</p>
      ) : null}
      footer={<div className="flex justify-end"><FeedbackDialog r={r} /></div>}
      technical={
        <>
          <VerdictCard r={r} />
          <TranslationPanel r={r} />
          <TamilNotice r={r} />
          <EvidenceList r={r} />
          <UrlBreakdown r={r} />
        </>
      }
    />
  );
}

interface PanelProps {
  active: boolean;
  seed: Seed | null;
  initial: HistoryItem | null;
  onTextChange: (text: string) => void;
  otherText: string;
  onUseOther: () => void;
}

function OtherModeHint({ kind, otherText, ownText, onUseOther }: { kind: CheckKind; otherText: string; ownText: string; onUseOther: () => void }) {
  const { t } = useLang();
  if (!otherText.trim() || otherText.trim() === ownText.trim()) return null;
  return (
    <button type="button" onClick={onUseOther} data-testid="use-other"
      className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
      <ArrowRightLeft className="size-4" aria-hidden />
      {t(kind === "shopping" ? "use_as_offer" : "use_as_message")}
    </button>
  );
}

function MessagePanel({ active, seed, initial, onTextChange, otherText, onUseOther, onCheckOffer }: PanelProps & { onCheckOffer: (text: string) => void }) {
  const { t } = useLang();
  const onError = useApiError();
  const [result, setResult] = useState<AnalyzeResult | null>(initial && !isShoppingItem(initial) ? initial : null);
  const [last, setLast] = useState<{ text: string; mode: Mode; sender: string } | null>(null);
  const [own, setOwn] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const [fresh, setFresh] = useState(false);

  const m = useMutation({
    mutationFn: ({ text, mode, sender, asMessage }: { text: string; mode: Mode; sender: string; asMessage?: boolean }) =>
      analyze(text, mode === "url" ? "url" : "auto", sender, asMessage),
    onSuccess: (r) => {
      setResult(r);
      setFresh(true);
      saveToHistory({ ...r, mode: "message" });
    },
    onError,
  });
  useScrollIntoView(fresh ? result : null, resultRef, active);

  const onClear = useCallback(() => {
    m.reset();
    setResult(null);
    setLast(null);
    toast.dismiss();
    requestAnimationFrame(() => focusInput("message"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- m.reset is stable
  }, []);
  const textChange = useCallback((s: string) => { setOwn(s); onTextChange(s); }, [onTextChange]);

  return (
    <div data-check="message" hidden={!active} className="space-y-6">
      <OtherModeHint kind="message" otherText={otherText} ownText={own} onUseOther={onUseOther} />
      <InputCard kind="message" active={active} seed={seed} pending={m.isPending} onClear={onClear} onTextChange={textChange}
        onSubmit={(text, mode, sender) => {
          if (m.isPending) return;
          setLast({ text, mode, sender });
          m.mutate({ text, mode, sender });
        }} />
      <div ref={resultRef} className="scroll-mt-20">
        {m.isPending ? (
          <ResultSkeleton />
        ) : result ? (
          <motion.div key={result.id} data-testid="message-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="grid items-start gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-6">
              <PageNotice r={result} pending={m.isPending} onAnalyseAnyway={() => last && m.mutate({ ...last, asMessage: true })}
                onCheckOffer={last ? () => onCheckOffer(last.text) : undefined} />
              {result.page_detected && !result.page_detected.message_analyzed ? (
                <>
                  <EvidenceList r={result} />
                  <UrlBreakdown r={result} />
                </>
              ) : (
                <MessageSimple r={result} />
              )}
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
    </div>
  );
}

function ShoppingPanel({ active, seed, initial, onTextChange, otherText, onUseOther }: PanelProps) {
  const { t } = useLang();
  const onError = useApiError();
  const [result, setResult] = useState<ShoppingResult | null>(initial && isShoppingItem(initial) ? initial.result : null);
  const [last, setLast] = useState<{ text: string; url?: string } | null>(null);
  const [own, setOwn] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const [fresh, setFresh] = useState(false);

  const sm = useMutation({
    mutationFn: ({ text, url }: { text: string; url?: string }) => shoppingCheck(text, url),
    onSuccess: (r) => {
      setResult(r);
      setFresh(true);
      saveToHistory(shoppingItem(r));
    },
    onError,
  });
  useScrollIntoView(fresh ? result : null, resultRef, active);

  const onClear = useCallback(() => {
    sm.reset();
    setResult(null);
    setLast(null);
    toast.dismiss();
    requestAnimationFrame(() => focusInput("shopping"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sm.reset is stable
  }, []);
  const textChange = useCallback((s: string) => { setOwn(s); onTextChange(s); }, [onTextChange]);

  // "Check again" with the product / price the user typed in front of the original text
  const recheck = (product: string, price: string) => {
    if (sm.isPending) return;
    const typed = [product.trim(), price.trim() ? `₹${price.trim().replace(/^₹\s*/, "")}` : ""].filter(Boolean).join("\n");
    const base = last ?? { text: result?.masked_text ?? "" };
    const next = { text: [typed, base.text].filter(Boolean).join("\n"), url: base.url };
    setLast(next);
    sm.mutate(next);
  };

  return (
    <div data-check="shopping" hidden={!active} className="space-y-6">
      <OtherModeHint kind="shopping" otherText={otherText} ownText={own} onUseOther={onUseOther} />
      <InputCard kind="shopping" active={active} seed={seed} pending={sm.isPending} onClear={onClear} onTextChange={textChange}
        onSubmit={(text, mode) => {
          if (sm.isPending) return;
          const req = mode === "url" ? { text: "", url: text } : { text };
          setLast(req);
          sm.mutate(req);
        }} />
      <div ref={resultRef} className="scroll-mt-20">
        {sm.isPending ? (
          <Skeleton className="h-72 max-w-3xl rounded-2xl" aria-busy="true" />
        ) : result ? (
          <motion.div key={`${result.score}-${result.price}-${result.masked_text}`} data-testid="shopping-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="max-w-3xl">
            <ShoppingOutcome r={result} pending={sm.isPending} onRecheck={recheck} />
            {(result.product || result.brand || result.price != null) && <div className="mt-6"><ThreatGraph shop={result} /></div>}
          </motion.div>
        ) : (
          <EmptyState icon={ShoppingBag} title={t("shop_empty_title")} subtitle={t("shop_empty_sub")} />
        )}
      </div>
    </div>
  );
}

function Analyzer() {
  const { t } = useLang();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind: CheckKind = sp.get("mode") === "shopping" ? "shopping" : "message";
  const [texts, setTexts] = useState<Record<CheckKind, string>>({ message: "", shopping: "" });
  const [seeds, setSeeds] = useState<Record<CheckKind, Seed | null>>({ message: null, shopping: null });
  // a History item opened from /history (read once, on the first client render)
  const [initial] = useState<HistoryItem | null>(() => (typeof window === "undefined" ? null : peekOpenItem()));
  useEffect(() => clearOpenItem(), []);

  const setKind = useCallback(
    (k: CheckKind) => {
      const q = new URLSearchParams(sp.toString());
      if (k === "shopping") q.set("mode", "shopping");
      else q.delete("mode");
      const qs = q.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );
  const onMsgText = useCallback((s: string) => setTexts((x) => (x.message === s ? x : { ...x, message: s })), []);
  const onShopText = useCallback((s: string) => setTexts((x) => (x.shopping === s ? x : { ...x, shopping: s })), []);
  const seed = (target: CheckKind, text: string, submit = false) =>
    setSeeds((x) => ({ ...x, [target]: { text, nonce: Date.now(), submit } }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t("analyze_title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(kind === "shopping" ? "shop_sub" : "analyze_sub")}</p>
      </div>
      <div role="radiogroup" aria-label={t("check_kind")} className="inline-flex flex-wrap gap-1 rounded-xl border bg-card p-1">
        {([["message", MessageSquareText, "check_message"], ["shopping", ShoppingBag, "check_shopping"]] as const).map(([k, Icon, label]) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
              kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
            <Icon className="size-4" aria-hidden />
            {t(label)}
          </button>
        ))}
      </div>
      <MessagePanel active={kind === "message"} seed={seeds.message} initial={initial} onTextChange={onMsgText}
        otherText={texts.shopping} onUseOther={() => seed("message", texts.shopping)}
        onCheckOffer={(text) => { seed("shopping", text, true); setKind("shopping"); }} />
      <ShoppingPanel active={kind === "shopping"} seed={seeds.shopping} initial={initial} onTextChange={onShopText}
        otherText={texts.message} onUseOther={() => seed("shopping", texts.message)} />
    </div>
  );
}

export function AnalyzeView() {
  return (
    <Suspense fallback={<ResultSkeleton />}>
      <Analyzer />
    </Suspense>
  );
}
