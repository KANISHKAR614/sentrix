"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, ArrowRightLeft, MessageSquareText, Network, ScanSearch, ShoppingBag, type LucideIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FeedbackDialog } from "@/components/analyze/feedback-dialog";
import { type CheckKind, InputCard, type Mode, type Seed } from "@/components/analyze/input-card";
import { ReportCard } from "@/components/analyze/report-card";
import { EvidenceList, PageNotice, TamilNotice, TranslationPanel, UrlBreakdown, VerdictCard } from "@/components/analyze/result-panels";
import { ShoppingOutcome } from "@/components/analyze/shopping-card";
import { SimpleCard } from "@/components/analyze/simple-card";
import { ThreatGraph } from "@/components/analyze/threat-graph";
import { EmptyState } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type AnalyzeResult, type ShoppingResult, analyze, shoppingCheck } from "@/lib/api";
import { type HistoryItem, clearOpenItem, isShoppingItem, openInAnalyze, peekOpenItem, saveToHistory, shoppingItem } from "@/lib/history";
import type { TKey } from "@/lib/i18n";
import { apiErrorText } from "@/lib/render";
import { simpleMessage } from "@/lib/simple";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";

export type Variant = "page" | "home";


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
function MessageSimple({ r, technical = true }: { r: AnalyzeResult; technical?: boolean }) {
  const { t } = useLang();
  return (
    <SimpleCard
      testId="message-simple"
      simple={simpleMessage(r)}
      tone={MSG_TONE[r.verdict]}
      note={r.translated && r.detected_language ? (
        <p className="text-small text-muted-foreground">{t("simple_translated", { lang: t(`lang_name_${r.detected_language}` as TKey) })}</p>
      ) : null}
      footer={<div className="flex justify-end"><FeedbackDialog r={r} /></div>}
      technical={technical ? (
        <>
          <VerdictCard r={r} />
          <TranslationPanel r={r} />
          <TamilNotice r={r} />
          <EvidenceList r={r} />
          <UrlBreakdown r={r} />
        </>
      ) : undefined}
    />
  );
}

const HIGHLIGHT_KINDS = new Set(["urgency", "credentials", "threat", "money", "delivery", "job", "link"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The (masked) message with the words that raised flags highlighted. */
function HighlightedMessage({ r }: { r: AnalyzeResult }) {
  const { t } = useLang();
  const text = r.original_text || r.report.masked_text;
  const terms = [...new Set(r.evidence.filter((e) => HIGHLIGHT_KINDS.has(e.kind)).flatMap((e) => e.terms))]
    .filter((x) => x && x.length > 1 && text.toLowerCase().includes(x.toLowerCase()))
    .sort((a, b) => b.length - a.length);
  const parts = terms.length ? text.split(new RegExp(`(${terms.map(esc).join("|")})`, "gi")) : [text];
  const lower = new Set(terms.map((x) => x.toLowerCase()));
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6" data-testid="highlighted-message">
      <h3 className="text-small font-semibold uppercase tracking-wider text-muted-foreground">{t("your_message")}</h3>
      <p className="mt-3 whitespace-pre-wrap break-words text-body">
        {parts.map((p, i) =>
          lower.has(p.toLowerCase()) ? <mark key={i} className="rounded bg-scam-soft px-0.5 text-scam">{p}</mark> : <span key={i}>{p}</span>,
        )}
      </p>
      {terms.length > 0 && <p className="mt-3 text-caption text-subtle">{t("your_message_note")}</p>}
    </section>
  );
}

/** Home: the result in place, with links to the full analysis. */
function HomeResultActions({ item }: { item: HistoryItem }) {
  const { t } = useLang();
  const router = useRouter();
  const go = (hash = "") => router.push(openInAnalyze(item) + hash);
  return (
    <div className="flex flex-wrap gap-2">
      <Button className="h-10 rounded-xl px-4" onClick={() => go()}>
        {t("open_full_analysis")} <ArrowRight />
      </Button>
      <Button variant="outline" className="h-10 rounded-xl px-4" onClick={() => go("#graph")}>
        <Network /> {t("view_threat_graph")}
      </Button>
    </div>
  );
}

interface PanelProps {
  variant: Variant;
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
      className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-small text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground">
      <ArrowRightLeft className="size-4" aria-hidden />
      {t(kind === "shopping" ? "use_as_offer" : "use_as_message")}
    </button>
  );
}

/** input (5 columns) | result (7 columns) on /analyze; stacked on the home hero and on phones */
function PanelGrid({ variant, input, result, below }: { variant: Variant; input: React.ReactNode; result: React.ReactNode; below?: React.ReactNode }) {
  if (variant === "home")
    return (
      <div className="space-y-6">
        {input}
        {result}
      </div>
    );
  return (
    <>
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:col-span-5">{input}</div>
        <div className="min-w-0 lg:col-span-7">{result}</div>
      </div>
      {below}
    </>
  );
}

function MessagePanel({ variant, active, seed, initial, onTextChange, otherText, onUseOther, onCheckOffer }: PanelProps & { onCheckOffer: (text: string) => void }) {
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
  const home = variant === "home";
  const pageOnly = result && result.page_detected && !result.page_detected.message_analyzed;

  return (
    <div data-check="message" hidden={!active} className="space-y-6">
      <PanelGrid
        variant={variant}
        input={
          <>
            <OtherModeHint kind="message" otherText={otherText} ownText={own} onUseOther={onUseOther} />
            <InputCard kind="message" compact={home} active={active} seed={seed} pending={m.isPending} onClear={onClear} onTextChange={textChange}
              onSubmit={(text, mode, sender) => {
                if (m.isPending) return;
                setLast({ text, mode, sender });
                m.mutate({ text, mode, sender });
              }} />
          </>
        }
        result={
          <div ref={resultRef} className="scroll-mt-24">
            {m.isPending ? (
              <Skeleton className="h-80 rounded-2xl" aria-busy="true" />
            ) : result ? (
              <div key={result.id} data-testid="message-result" className="animate-fade-up space-y-6">
                <PageNotice r={result} pending={m.isPending} onAnalyseAnyway={() => last && m.mutate({ ...last, asMessage: true })}
                  onCheckOffer={last ? () => onCheckOffer(last.text) : undefined} />
                {pageOnly ? (
                  !home && (
                    <>
                      <EvidenceList r={result} />
                      <UrlBreakdown r={result} />
                    </>
                  )
                ) : (
                  <MessageSimple r={result} technical={!home} />
                )}
                {home ? <HomeResultActions item={{ ...result, mode: "message" }} /> : !pageOnly && <HighlightedMessage r={result} />}
              </div>
            ) : home ? null : (
              <EmptyState icon={ScanSearch} title={t("empty_title")} subtitle={t("empty_sub")} />
            )}
          </div>
        }
        below={result && !home ? (
          <div id="graph-message" className="mt-6 scroll-mt-24 space-y-6">
            <ThreatGraph r={result} />
            <ReportCard r={result} />
          </div>
        ) : null}
      />
    </div>
  );
}

function ShoppingPanel({ variant, active, seed, initial, onTextChange, otherText, onUseOther }: PanelProps) {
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
  const home = variant === "home";
  const hasGraph = result && (result.product || result.brand || result.price != null);

  return (
    <div data-check="shopping" hidden={!active} className="space-y-6">
      <PanelGrid
        variant={variant}
        input={
          <>
            <OtherModeHint kind="shopping" otherText={otherText} ownText={own} onUseOther={onUseOther} />
            <InputCard kind="shopping" compact={home} active={active} seed={seed} pending={sm.isPending} onClear={onClear} onTextChange={textChange}
              onSubmit={(text, mode) => {
                if (sm.isPending) return;
                const req = mode === "url" ? { text: "", url: text } : { text };
                setLast(req);
                sm.mutate(req);
              }} />
          </>
        }
        result={
          <div ref={resultRef} className="scroll-mt-24">
            {sm.isPending ? (
              <Skeleton className="h-80 rounded-2xl" aria-busy="true" />
            ) : result ? (
              <div key={`${result.score}-${result.price}-${result.masked_text}`} data-testid="shopping-result" className="animate-fade-up space-y-6">
                <ShoppingOutcome r={result} pending={sm.isPending} onRecheck={recheck} />
                {home && <HomeResultActions item={shoppingItem(result)} />}
              </div>
            ) : home ? null : (
              <EmptyState icon={ShoppingBag} title={t("shop_empty_title")} subtitle={t("shop_empty_sub")} />
            )}
          </div>
        }
        below={hasGraph && !home ? (
          <div id="graph-shopping" className="mt-6 scroll-mt-24">
            <ThreatGraph shop={result} />
          </div>
        ) : null}
      />
    </div>
  );
}

/** Home: two big, clear choices. /analyze: a compact segmented switch. Both keep ?mode=shopping in the URL. */
function KindSwitch({ variant, kind, setKind }: { variant: Variant; kind: CheckKind; setKind: (k: CheckKind) => void }) {
  const { t } = useLang();
  const opts: [CheckKind, LucideIcon, TKey, TKey][] = [
    ["message", MessageSquareText, "check_message_big", "check_message_hint"],
    ["shopping", ShoppingBag, "check_shopping_big", "check_shopping_hint"],
  ];
  if (variant === "home")
    return (
      <div role="radiogroup" aria-label={t("check_kind")} className="grid gap-3 sm:grid-cols-2">
        {opts.map(([k, Icon, label, hint]) => {
          const on = kind === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setKind(k)}
              className={cn("flex items-center gap-3 rounded-2xl border p-4 text-left transition-[background-color,border-color,box-shadow] duration-200",
                on ? "border-primary/60 bg-accent shadow-glow" : "bg-card hover:border-border-strong hover:bg-muted/50")}>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-body font-semibold">{t(label)}</span>
                <span className="block text-small text-muted-foreground">{t(hint)}</span>
              </span>
            </button>
          );
        })}
      </div>
    );
  return (
    <div role="radiogroup" aria-label={t("check_kind")} className="inline-flex flex-wrap gap-1 rounded-xl border bg-card p-1">
      {([["message", MessageSquareText, "check_message"], ["shopping", ShoppingBag, "check_shopping"]] as const).map(([k, Icon, label]) => (
        <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
          className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-small font-medium transition-colors duration-150",
            kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
          <Icon className="size-4" aria-hidden />
          {t(label)}
        </button>
      ))}
    </div>
  );
}

function Analyzer({ variant, kind, setKind }: { variant: Variant; kind: CheckKind; setKind: (k: CheckKind) => void }) {
  const { t } = useLang();
  const [texts, setTexts] = useState<Record<CheckKind, string>>({ message: "", shopping: "" });
  const [seeds, setSeeds] = useState<Record<CheckKind, Seed | null>>({ message: null, shopping: null });
  // a History item opened from /history or from the home result (read once, on the first client render)
  const [initial] = useState<HistoryItem | null>(() => (typeof window === "undefined" || variant === "home" ? null : peekOpenItem()));
  useEffect(() => {
    if (variant === "home") return;
    clearOpenItem();
    if (window.location.hash === "#graph") {
      const id = setTimeout(() => document.getElementById(`graph-${kind}`)?.scrollIntoView({ block: "start" }), 400);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const onMsgText = useCallback((s: string) => setTexts((x) => (x.message === s ? x : { ...x, message: s })), []);
  const onShopText = useCallback((s: string) => setTexts((x) => (x.shopping === s ? x : { ...x, shopping: s })), []);
  const seed = (target: CheckKind, text: string, submit = false) =>
    setSeeds((x) => ({ ...x, [target]: { text, nonce: Date.now(), submit } }));

  return (
    <div className="space-y-6">
      {variant === "page" && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[2rem] leading-[2.5rem] font-semibold tracking-[-0.02em] sm:text-h1">{t(kind === "shopping" ? "shop_title" : "analyze_title")}</h1>
            <p className="mt-2 text-body text-muted-foreground">{t(kind === "shopping" ? "shop_sub" : "analyze_sub")}</p>
          </div>
          <KindSwitch variant={variant} kind={kind} setKind={setKind} />
        </div>
      )}
      {variant === "home" && <KindSwitch variant={variant} kind={kind} setKind={setKind} />}
      <MessagePanel variant={variant} active={kind === "message"} seed={seeds.message} initial={initial} onTextChange={onMsgText}
        otherText={texts.shopping} onUseOther={() => seed("message", texts.shopping)}
        onCheckOffer={(text) => { seed("shopping", text, true); setKind("shopping"); }} />
      <ShoppingPanel variant={variant} active={kind === "shopping"} seed={seeds.shopping} initial={initial} onTextChange={onShopText}
        otherText={texts.message} onUseOther={() => seed("shopping", texts.message)} />
    </div>
  );
}

/** Reads ?mode= from the URL; needs the Suspense boundary below. */
function AnalyzerWithMode({ variant }: { variant: Variant }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind: CheckKind = sp.get("mode") === "shopping" ? "shopping" : "message";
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
  return <Analyzer variant={variant} kind={kind} setKind={setKind} />;
}

const noop = () => {};

export function AnalyzeView({ variant = "page" }: { variant?: Variant }) {
  // the prerendered HTML is the real analyser in message mode (not a skeleton), so nothing jumps on load
  return (
    <Suspense fallback={<Analyzer variant={variant} kind="message" setKind={noop} />}>
      <AnalyzerWithMode variant={variant} />
    </Suspense>
  );
}
