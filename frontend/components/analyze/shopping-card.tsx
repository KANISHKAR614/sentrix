"use client";

import { AlertOctagon, AlertTriangle, ChevronDown, PencilLine, RefreshCw, ScanEye, ShieldCheck, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useLang } from "@/components/lang";
import type { ShoppingResult, ShoppingVerdict } from "@/lib/api";
import { hasKey, type TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STYLE: Record<ShoppingVerdict, { icon: typeof ShieldCheck; text: string; bar: string; bg: string }> = {
  fake: { icon: AlertOctagon, text: "text-scam", bar: "bg-scam", bg: "bg-scam-soft" },
  careful: { icon: AlertTriangle, text: "text-warn", bar: "bg-warn", bg: "bg-warn-soft" },
  ok: { icon: ShieldCheck, text: "text-safe", bar: "bg-safe", bg: "bg-safe-soft" },
};

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Shopping Scam Check result: verdict, one main sentence, three tips, and the points under "Why?". */
export function ShoppingCard({ r }: { r: ShoppingResult }) {
  const { t } = useLang();
  const s = STYLE[r.verdict];
  const Icon = s.icon;
  const ref = r.reference;
  const vars = {
    item: ref?.label ?? r.product ?? r.brand ?? "",
    usual: ref ? inr(ref.genuine_low) : "",
    price: r.price != null ? inr(r.price) : "",
  };
  const mainKey = `sh_main_${r.main}` as TKey;
  const line = (kind: string, params: Record<string, string>) => {
    const k = `sh_adj_${kind}`;
    if (!hasKey(k)) return kind;
    return t(k as TKey, { ...params, flags: (params.flags ?? "").split(",").filter(Boolean).map((f) => (hasKey(`sh_pay_${f}`) ? t(`sh_pay_${f}` as TKey) : f)).join(t("list_sep")) });
  };
  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-soft" aria-live="polite">
      <div className={cn("h-1.5", s.bar)} />
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <ShoppingBag className="mr-1 inline size-3.5" aria-hidden />
            {t("sh_title")}
          </div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{t("sh_prototype")}</span>
        </div>
        <div className={cn("flex items-start gap-3 rounded-xl p-4", s.bg)}>
          <Icon className={cn("mt-0.5 size-7 shrink-0", s.text)} aria-hidden />
          <div className="min-w-0">
            <h2 className={cn("text-2xl font-bold tracking-tight", s.text)}>{t(`sh_verdict_${r.verdict}` as TKey)}</h2>
            <p className="mt-1 text-base leading-relaxed">{t(mainKey, vars)}</p>
          </div>
        </div>
        {r.price_unclear && <p className="text-sm text-warn">{t("sh_price_unclear")}</p>}
        <ul className="space-y-2 text-sm">
          {(["sh_tip_advance", "sh_tip_cod", "sh_tip_upi"] as const).map((k) => (
            <li key={k} className="flex gap-2">
              <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
              {t(k)}
            </li>
          ))}
        </ul>
        {ref && (
          <p className="text-xs text-muted-foreground">
            {t("sh_ref_source", { item: ref.label, usual: inr(ref.genuine_low), source: ref.source, date: ref.checked_on })}
          </p>
        )}
        <details className="group rounded-xl border bg-background/60 p-3 text-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
            {t("sh_why")}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <dl className="mt-3 space-y-1">
            {r.adjustments.length === 0 && <p className="text-muted-foreground">{t("sh_adj_none")}</p>}
            {r.adjustments.map((a) => (
              <div key={a.kind} className="flex items-baseline justify-between gap-3">
                <dt className="min-w-0 break-words text-muted-foreground">{line(a.kind, a.params)}</dt>
                <dd className={cn("shrink-0 font-medium tabular-nums", a.points < 0 ? "text-safe" : "text-scam")}>
                  {a.points > 0 ? "+" : "−"}{fmtPts(Math.abs(a.points))}
                </dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t pt-1.5">
              <dt className="font-medium">{t("sh_total")}</dt>
              <dd className="font-semibold tabular-nums">{fmtPts(r.score)} / 100</dd>
            </div>
          </dl>
          {r.info.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {r.info.map((i, n) => (
                <li key={n}>{hasKey(`sh_info_${i.kind}`) ? t(`sh_info_${i.kind}` as TKey, i.params) : i.kind}</li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{t("sh_rule")}</p>
        </details>
        <p className="text-xs text-muted-foreground">{t("sh_disclaimer")}</p>
      </div>
    </section>
  );
}

/** Editable Product / Price fields, sent back in front of the original text ("Check again"). */
function OfferFix({ needProduct, needPrice, note, pending, onRecheck }: {
  needProduct: boolean; needPrice: boolean; note: TKey; pending: boolean; onRecheck: (product: string, price: string) => void;
}) {
  const { t } = useLang();
  const [product, setProduct] = useState("");
  const [price, setPrice] = useState("");
  const ready = (needProduct && product.trim()) || (needPrice && price.trim());
  return (
    <form data-testid="offer-fix" className="space-y-3 rounded-2xl border border-warn/40 bg-card p-5 shadow-soft"
      onSubmit={(e) => { e.preventDefault(); if (ready && !pending) onRecheck(product, price); }}>
      <p className="flex gap-2 text-sm font-medium">
        <PencilLine className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        {t(note)}
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        {needProduct && (
          <label className="block text-sm">
            <span className="text-muted-foreground">{t("offer_product")}</span>
            <input value={product} onChange={(e) => setProduct(e.target.value)} maxLength={120} name="product"
              className="mt-1 block h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30" />
          </label>
        )}
        {needPrice && (
          <label className="block text-sm">
            <span className="text-muted-foreground">{t("offer_price")}</span>
            <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,₹]/g, ""))} inputMode="decimal" maxLength={12} name="price"
              className="mt-1 block h-10 w-full rounded-xl border bg-background px-3 text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30" />
          </label>
        )}
        <button type="submit" disabled={!ready || pending}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50">
          <RefreshCw className="size-4" aria-hidden /> {t("offer_check_again")}
        </button>
      </div>
    </form>
  );
}

/**
 * The shopping result with its "couldn't read" states:
 *  - no product/brand AND no price: no verdict, only "We couldn't read this clearly" + both fields;
 *  - price missing: the verdict, plus fields to type the price (and the product if unknown);
 *  - price found but product unknown: the verdict, plus a product field to check the price.
 */
export function ShoppingOutcome({ r, pending, onRecheck }: { r: ShoppingResult; pending: boolean; onRecheck: (product: string, price: string) => void }) {
  const { t } = useLang();
  const priceMissing = r.price == null || r.price_unclear;
  const productMissing = !r.product && !r.brand;
  if (priceMissing && productMissing)
    return (
      <div className="space-y-4">
        <section data-testid="offer-unreadable" className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6" aria-live="polite">
          <div className="flex items-start gap-3">
            <ScanEye className="mt-1 size-7 shrink-0 text-warn" aria-hidden />
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{t("offer_unreadable_title")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("offer_unreadable_body")}</p>
            </div>
          </div>
        </section>
        <OfferFix needProduct needPrice note="offer_type_both" pending={pending} onRecheck={onRecheck} />
      </div>
    );
  return (
    <div className="space-y-4">
      <ShoppingCard r={r} />
      {priceMissing ? (
        <OfferFix needProduct={productMissing} needPrice note="offer_need_price" pending={pending} onRecheck={onRecheck} />
      ) : productMissing ? (
        <OfferFix needProduct needPrice={false} note="offer_need_product" pending={pending} onRecheck={onRecheck} />
      ) : null}
    </div>
  );
}
