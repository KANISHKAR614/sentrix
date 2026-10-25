"use client";

import { useQuery } from "@tanstack/react-query";
import { BarChart3, Cpu, Database, FlaskConical, Grid3x3, Languages, Layers, RefreshCw, ServerOff, ShoppingBag, Target, Gauge } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, MeasuredEn, SectionCard, StatTile, pct } from "@/components/app/common";
import { LanguageSupport } from "@/components/app/language-support";
import { PipelineEval, ScoringRule } from "@/components/app/pipeline-eval";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type Metrics, type Scores, getMetrics } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type MetricKey = "f1" | "precision" | "recall" | "accuracy";
const METRIC_LABEL: Record<MetricKey, TKey> = { f1: "m_f1", precision: "m_precision", recall: "m_recall", accuracy: "m_accuracy" };

function roleKey(key: string): TKey {
  if (key === "spam") return "m_role_sms";
  if (key === "easy_ham" || key === "hard_ham") return "m_role_legit";
  if (key === "phishing") return "m_role_phish";
  if (key === "multi") return "m_role_excluded";
  if (key === "features") return "m_role_url";
  if (key === "ham_links") return "m_role_ham_links";
  return "m_role_custom";
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{label}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div key={p.name} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums">{pct(p.value)}</span>
          </div>
        ))}
    </div>
  );
}

function CompareChart({ m }: { m: Metrics }) {
  const { t } = useLang();
  const [metric, setMetric] = useState<MetricKey>("f1");
  const lr = m.text.logistic_regression;
  const nb = m.text.naive_bayes;
  const url = m.url[m.url.selected as "random_forest" | "logistic_regression"];
  const rows = [
    { slice: t("slice_overall"), lr: lr.overall?.[metric], nb: nb.overall?.[metric], url: null },
    { slice: t("slice_sms"), lr: lr.sms?.[metric], nb: nb.sms?.[metric], url: null },
    { slice: t("slice_email"), lr: lr.email?.[metric], nb: nb.email?.[metric], url: null },
    { slice: t("slice_url"), lr: null, nb: null, url: url?.[metric] },
  ];
  const series = [
    { key: "lr", name: t("model_lr"), color: "var(--chart-1)" },
    { key: "nb", name: t("model_nb"), color: "var(--chart-2)" },
    { key: "url", name: t("model_url"), color: "var(--chart-3)" },
  ];
  return (
    <SectionCard
      title={t("m_compare")}
      subtitle={`${t("m_compare_sub")} · ${t("measured_en")}`}
      summary={t("m_sum_compare")}
      icon={BarChart3}
      action={
        <div role="radiogroup" aria-label={t("m_metric")} className="inline-flex max-w-full flex-wrap rounded-lg bg-muted p-0.5 text-xs">
          {(Object.keys(METRIC_LABEL) as MetricKey[]).map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={metric === k}
              onClick={() => setMetric(k)}
              className={cn("rounded-md px-2.5 py-1.5 font-medium", metric === k ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {t(METRIC_LABEL[k])}
            </button>
          ))}
        </div>
      }
    >
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="slice" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{t("view_table")}</summary>
        <Table className="mt-2">
          <TableHeader>
            <TableRow>
              <TableHead>{t(METRIC_LABEL[metric])}</TableHead>
              {series.map((s) => (
                <TableHead key={s.key} className="text-right">{s.name}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.slice}>
                <TableCell>{r.slice}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(r.lr)}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(r.nb)}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(r.url)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </SectionCard>
  );
}

function ConfusionMatrix({ s }: { s: Scores }) {
  const { t } = useLang();
  const [[tn, fp], [fn, tp]] = s.confusion_matrix;
  const max = Math.max(tn, fp, fn, tp, 1);
  // sequential blue ramp (light -> dark), text flips to white on dark cells
  const ramp = ["#ecfeff", "#cffafe", "#a5f3fc", "#22d3ee", "#0891b2", "#0e7490"];
  const cell = (v: number, key: TKey) => {
    const idx = Math.min(ramp.length - 1, Math.floor((Math.sqrt(v / max)) * (ramp.length - 1)));
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl p-2 text-center" style={{ background: ramp[idx], color: idx >= 4 ? "#ffffff" : "#0f172a" }} title={`${t(key)}: ${v}`}>
        <div className="text-2xl font-bold tabular-nums sm:text-3xl">{v.toLocaleString()}</div>
        <div className="max-w-full text-[11px] font-medium leading-tight opacity-90">{t(key)}</div>
      </div>
    );
  };
  return (
    <SectionCard title={t("m_confusion")} subtitle={`${t("m_confusion_sub")} · ${t("measured_en")}`} icon={Grid3x3}
      summary={t("m_sum_confusion", { n: (tn + fp + fn + tp).toLocaleString(), fn: fn.toLocaleString(), fp: fp.toLocaleString() })}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 text-xs [overflow-wrap:anywhere]">
        <div />
        <div className="text-center font-medium text-muted-foreground">
          {t("cm_predicted")}: {t("cm_legit")}
        </div>
        <div className="text-center font-medium text-muted-foreground">
          {t("cm_predicted")}: {t("cm_scam")}
        </div>
        <div className="flex items-center font-medium text-muted-foreground [writing-mode:vertical-rl] rotate-180">
          {t("cm_actual")}: {t("cm_legit")}
        </div>
        {cell(tn, "cm_tn")}
        {cell(fp, "cm_fp")}
        <div className="flex items-center font-medium text-muted-foreground [writing-mode:vertical-rl] rotate-180">
          {t("cm_actual")}: {t("cm_scam")}
        </div>
        {cell(fn, "cm_fn")}
        {cell(tp, "cm_tp")}
      </div>
    </SectionCard>
  );
}

function ScoreRow({ name, s }: { name: string; s?: Scores }) {
  if (!s) return null;
  return (
    <TableRow>
      <TableCell className="font-medium">{name}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.accuracy)}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.precision)}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.recall)}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.f1)}</TableCell>
      <TableCell className="text-right tabular-nums">{s.n.toLocaleString()}</TableCell>
    </TableRow>
  );
}

export function MetricsView() {
  const { t } = useLang();
  const q = useQuery({ queryKey: ["metrics"], queryFn: getMetrics });

  if (q.isLoading)
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  if (q.isError || !q.data)
    return (
      <EmptyState icon={ServerOff} title={t("metrics_offline")} subtitle={t("err_network")}>
        <Button variant="outline" className="mt-2 h-10 rounded-xl px-4" onClick={() => q.refetch()}>
          <RefreshCw /> {t("retry")}
        </Button>
      </EmptyState>
    );

  const m = q.data;
  const lr = m.text.logistic_regression;
  const urlSel = m.url[m.url.selected as "random_forest" | "logistic_regression"];
  const ov = m.overlap;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1">{t("metrics_title")}</h1>
        <p className="mt-2 text-body text-muted-foreground">{t("metrics_sub")}</p>
        <MeasuredEn className="mt-3" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={t("m_f1")} value={pct(lr.overall.f1)} icon={Target} hint={t("model_lr")} />
        <StatTile label={t("m_precision")} value={pct(lr.overall.precision)} icon={Gauge} hint={t("model_lr")} />
        <StatTile label={t("m_recall")} value={pct(lr.overall.recall)} icon={Layers} hint={t("model_lr")} />
        <StatTile label={t("preview_dataset")} value={m.dataset.text_rows.toLocaleString()} icon={Database} hint={`${t("preview_urls")}: ${m.dataset.url_rows.toLocaleString()}`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <CompareChart m={m} />
        <ConfusionMatrix s={lr.overall} />
      </div>

      <SectionCard title={t("m_compare")} subtitle={t("measured_en")} icon={Target} summary={t("m_sum_table")}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("preview_model")}</TableHead>
                <TableHead className="text-right">{t("m_accuracy")}</TableHead>
                <TableHead className="text-right">{t("m_precision")}</TableHead>
                <TableHead className="text-right">{t("m_recall")}</TableHead>
                <TableHead className="text-right">{t("m_f1")}</TableHead>
                <TableHead className="text-right">n</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <ScoreRow name={`${t("model_lr")} · ${t("slice_overall")}`} s={lr.overall} />
              <ScoreRow name={`${t("model_lr")} · ${t("slice_sms")}`} s={lr.sms} />
              <ScoreRow name={`${t("model_lr")} · ${t("slice_email")}`} s={lr.email} />
              <ScoreRow name={`${t("model_nb")} · ${t("slice_overall")}`} s={m.text.naive_bayes.overall} />
              <ScoreRow name={`${t("model_nb")} · ${t("slice_sms")}`} s={m.text.naive_bayes.sms} />
              <ScoreRow name={`${t("model_nb")} · ${t("slice_email")}`} s={m.text.naive_bayes.email} />
              <ScoreRow name={`${t("model_url")} · ${m.url.selected.replace("_", " ")}`} s={urlSel} />
              <ScoreRow name={`${t("model_url")} · ${t("m_domain_check")}`} s={m.url.domain_disjoint_check} />
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <SectionCard title={t("m_files")} icon={Database} summary={t("m_sum_files")}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("m_file")}</TableHead>
                <TableHead>{t("m_role")}</TableHead>
                <TableHead className="text-right">{t("m_rows_raw")}</TableHead>
                <TableHead className="text-right">{t("m_rows_used")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(m.files).map(([key, f]) => (
                <TableRow key={key}>
                  <TableCell className="max-w-[220px] truncate font-mono text-xs" title={f.file}>{f.file}</TableCell>
                  <TableCell className={cn(key === "multi" && "text-warn")}>{t(roleKey(key))}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.rows_raw?.toLocaleString() ?? "–"}</TableCell>
                  <TableCell className="text-right tabular-nums">{key === "multi" ? 0 : (f.rows_used?.toLocaleString() ?? "–")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {ov && (
          <div className="mt-4 rounded-xl border border-warn/30 bg-warn-soft p-4 text-sm">
            <div className="font-semibold text-warn">{t("m_overlap")}</div>
            <p className="mt-1">{t("m_overlap_text", { n: ov.overlapping.toLocaleString(), total: ov.total.toLocaleString(), pct: (ov.ratio * 100).toFixed(1) })}</p>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <SectionCard title={t("m_model_info")} icon={Cpu} summary={t("m_sum_info")}>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              [t("m_version"), m.model_version],
              [t("m_trained"), m.training_date.replace("T", " ").slice(0, 16) + " UTC"],
              [t("m_source"), m.data_source],
              [t("m_sklearn"), m.sklearn_version],
              [t("m_url_selected"), m.url.selected.replace("_", " ")],
              [t("m_domain_check"), `${t("m_f1")} ${pct(m.url.domain_disjoint_check.f1)}`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-muted/60 p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-0.5 break-all font-mono text-xs font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
        <SectionCard title={t("m_tamil")} icon={Languages}>
          <p className={cn("rounded-xl p-4 text-sm", m.tamil_data_found ? "bg-safe-soft" : "bg-warn-soft")}>
            {m.tamil_data_found ? t("m_tamil_yes") : t("m_tamil_no")}
          </p>
        </SectionCard>
      </div>

      <PipelineEval m={m} />

      <ScoringRule m={m} />

      <LanguageSupport m={m} />

      <SectionCard title={t("m_shop_title")} subtitle={t("m_shop_sub")} icon={ShoppingBag} summary={t("m_sum_shop")}>
        {(() => {
          const s = m.shopping_eval;
          if (!s || s.n_fake + s.n_genuine === 0) return <p className="text-sm text-muted-foreground">{t("m_shop_none")}</p>;
          if (s.status !== "ok" || !s.fake_only)
            return <p className="text-sm text-muted-foreground">{t("m_shop_few", { fake: s.n_fake, genuine: s.n_genuine, min: s.min_per_class })}</p>;
          return (
            <p className="text-sm tabular-nums">
              {t("m_shop_prf", { p: pct(s.fake_only.precision), r: pct(s.fake_only.recall), f: pct(s.fake_only.f1) })}
            </p>
          );
        })()}
      </SectionCard>

      <SectionCard title={t("m_real")} subtitle={t("m_real_sub")} icon={FlaskConical} summary={t("m_sum_real")}>
        {m.real_eval ? (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("m_language")}</TableHead>
                    <TableHead className="text-right">{t("m_accuracy")}</TableHead>
                    <TableHead className="text-right">{t("m_precision")}</TableHead>
                    <TableHead className="text-right">{t("m_recall")}</TableHead>
                    <TableHead className="text-right">{t("m_f1")}</TableHead>
                    <TableHead className="text-right">n</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <ScoreRow name={t("slice_overall")} s={m.real_eval.overall} />
                  {Object.entries(m.real_eval.per_language).map(([lang, s]) => (
                    <ScoreRow key={lang} name={lang} s={s} />
                  ))}
                </TableBody>
              </Table>
            </div>
            {m.real_eval.top_mistakes.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">{t("m_mistakes")}</h3>
                <ul className="mt-2 divide-y text-sm">
                  {m.real_eval.top_mistakes.map((x, i) => (
                    <li key={i} className="flex gap-3 py-2">
                      <span className="w-16 shrink-0 text-xs text-muted-foreground">
                        {t("m_label")} {x.label} · {pct(x.probability)}
                      </span>
                      <span className="min-w-0 break-words">{x.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("m_real_none")}</p>
        )}
      </SectionCard>
    </div>
  );
}
