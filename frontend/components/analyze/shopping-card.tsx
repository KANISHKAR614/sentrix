"use client";

import { PencilLine, RefreshCw, ScanEye, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { SimpleCard, type Tone3 } from "@/components/analyze/simple-card";
import { useLang } from "@/components/lang";
import type { ShoppingResult, ShoppingVerdict } from "@/lib/api";
import { hasKey, type TKey } from "@/lib/i18n";
import { simpleShopping } from "@/lib/simple";
import { cn } from "@/lib/utils";

const TONE: Record<ShoppingVerdict, Tone3> = { fake: "danger", careful: "warning", ok: "success" };

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Shopping Scam Check result: the plain-language card, with the points breakdown under "Show technical details". */
export function ShoppingCard({ r }: { r: ShoppingResult }) {
  const { t } = useLang();
  const ref = r.reference;
  const vars = {
    item: ref?.label ?? r.product ?? r.brand ?? "",
    usual: ref ? inr(ref.genuine_low) : "",
    price: r.price != null ? inr(r.price) : "",
  };
  const showMain = ["price_far_below", "price_usual", "price_below"].includes(r.main);
  const line = (kind: string, params: Record<string, string>) => {
    const k = `sh_adj_${kind}`;
    if (!hasKey(k)) return kind;
    return t(k as TKey, { ...params, flags: (params.flags ?? "").split(",").filter(Boolean).map((f) => (hasKey(`sh_pay_${f}`) ? t(`sh_pay_${f}` as TKey) : f)).join(t("list_sep")) });
  };
  return (
    <SimpleCard
      testId="shopping-card"
      simple={simpleShopping(r)}
      tone={TONE[r.verdict]}
      kicker={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <ShoppingBag className="mr-1 inline size-3.5" aria-hidden />
            {t("sh_title")}
          </div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{t("sh_prototype")}</span>
        </div>
      }
      main={showMain ? t(`sh_main_${r.main}` as TKey, vars) : undefined}
      note={
        ref ? (
          <p className="text-xs text-muted-foreground">
            {t("sh_ref_source", { item: ref.label, usual: inr(ref.genuine_low), source: ref.source, date: ref.checked_on })}
          </p>
        ) : null
      }
      footer={<p className="text-xs text-muted-foreground">{t("sh_disclaimer")}</p>}
      technical={
        <div className="text-sm">
          <dl className="space-y-1">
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
        </div>
      }
    />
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
