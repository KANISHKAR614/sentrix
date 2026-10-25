"use client";

import { useQuery } from "@tanstack/react-query";
import { FlaskConical, Languages } from "lucide-react";
import { SectionCard, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type LanguageEval, type Metrics, type Scores, getHealth } from "@/lib/api";
import { type TKey, hasKey, reviewStatus } from "@/lib/i18n";
import { LANGS, type Lang, NATIVE_NAME } from "@/lib/locales";
import { cn } from "@/lib/utils";

// Every cell comes from data: locale files (_reviewStatus), /api/health (translator) and /api/metrics.
export function useLanguageStatus(m: Metrics | undefined) {
  const { t } = useLang();
  const health = useQuery({ queryKey: ["health"], queryFn: getHealth, refetchInterval: 15_000 });
  const review = useQuery({
    queryKey: ["review-status"],
    queryFn: async () => Object.fromEntries(await Promise.all(LANGS.map(async (l) => [l, await reviewStatus(l)]))),
    staleTime: Infinity,
  });
  const tr = health.data?.translator;
  const evals = m?.language_eval ?? {};

  const ui = (l: Lang) => {
    const s = review.data?.[l];
    if (!s) return "…";
    return t(s === "source" ? "ls_ui_source" : s === "reviewed" ? "ls_ui_reviewed" : "ls_ui_draft");
  };
  const analysis = (l: Lang): { text: string; tone: "ok" | "warn" | "muted" } => {
    if (l === "en") return { text: t("ls_an_native"), tone: "ok" };
    if (tr === "ready") return { text: t("ls_an_translation"), tone: "ok" };
    if (tr === "loading") return { text: t("ls_an_loading"), tone: "warn" };
    if (!health.data) return { text: "…", tone: "muted" };
    return l === "ta" ? { text: t("ls_an_tamil_rules"), tone: "warn" } : { text: t("ls_an_off"), tone: "warn" };
  };
  const evaluated = (l: Lang): { text: string; done: boolean } => {
    if (l === "en") return { text: m ? t("ls_ev_en", { n: m.dataset.text_test.toLocaleString() }) : "…", done: !!m };
    const e = evals[l];
    if (e?.metrics?.f1 != null) return { text: t("ls_ev_yes", { f1: pct(e.metrics.f1), n: e.rows_used.toLocaleString() }), done: true };
    return { text: t("ls_ev_no"), done: false };
  };
  return { ui, analysis, evaluated };
}

export function LanguageSupport({ m }: { m: Metrics }) {
  const { t } = useLang();
  const { ui, analysis, evaluated } = useLanguageStatus(m);

  return (
    <SectionCard title={t("ls_title")} subtitle={t("ls_sub")} icon={Languages} summary={t("m_sum_lang")}>
      {/* phones: one card per language so the Evaluated column is never scrolled off-screen */}
      <ul className="space-y-3 md:hidden">
        {LANGS.map((l) => {
          const a = analysis(l);
          const ev = evaluated(l);
          return (
            <li key={l} className="rounded-xl border bg-background/60 p-3 text-sm">
              <div className="font-medium">
                <span lang={l}>{NATIVE_NAME[l]}</span>
                {l !== "en" && <span className="ml-2 text-xs font-normal text-muted-foreground">{t(`lang_name_${l}` as TKey)}</span>}
              </div>
              <dl className="mt-2 space-y-1.5">
                {[
                  [t("ls_col_ui"), ui(l), ""],
                  [t("ls_col_analysis"), a.text, a.tone === "warn" ? "text-warn" : ""],
                  [t("ls_col_eval"), ev.text, ev.done ? "font-medium" : "text-muted-foreground"],
                ].map(([k, v, cls]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className={cls}>{v}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("ls_col_lang")}</TableHead>
              <TableHead>{t("ls_col_ui")}</TableHead>
              <TableHead>{t("ls_col_analysis")}</TableHead>
              <TableHead>{t("ls_col_eval")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {LANGS.map((l) => {
              const a = analysis(l);
              const ev = evaluated(l);
              return (
                <TableRow key={l}>
                  <TableCell className="font-medium">
                    <span lang={l}>{NATIVE_NAME[l]}</span>
                    {l !== "en" && <span className="block text-xs font-normal text-muted-foreground">{t(`lang_name_${l}` as TKey)}</span>}
                  </TableCell>
                  <TableCell className="min-w-40 whitespace-normal text-sm">{ui(l)}</TableCell>
                  <TableCell className={cn("min-w-40 whitespace-normal text-sm", a.tone === "warn" && "text-warn")}>{a.text}</TableCell>
                  <TableCell className={cn("min-w-44 whitespace-normal text-sm", ev.done ? "font-medium" : "text-muted-foreground")}>{ev.text}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {Object.values(m.language_eval ?? {})
        .filter((e) => e.lang !== "en")
        .map((e) => (
          <EvalDetail key={e.lang} e={e} />
        ))}
    </SectionCard>
  );
}

function ScoreLine({ label, s }: { label: string; s?: Scores }) {
  const { t } = useLang();
  if (!s) return null;
  return (
    <TableRow>
      <TableCell className="whitespace-normal font-medium">{label}</TableCell>
      <TableCell className="text-right font-semibold tabular-nums">{pct(s.f1)}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.precision)}</TableCell>
      <TableCell className="text-right tabular-nums">{pct(s.recall)}</TableCell>
      <TableCell className="hidden text-right font-mono text-xs tabular-nums sm:table-cell" title={`${t("cm_tn")}, ${t("cm_fp")}, ${t("cm_fn")}, ${t("cm_tp")}`}>
        {s.confusion_matrix.flat().join(" / ")}
      </TableCell>
      <TableCell className="hidden text-right tabular-nums sm:table-cell">{s.n.toLocaleString()}</TableCell>
    </TableRow>
  );
}

function EvalDetail({ e }: { e: LanguageEval }) {
  const { t } = useLang();
  const language = hasKey(`lang_name_${e.lang}`) ? t(`lang_name_${e.lang}` as TKey) : e.lang;
  const b = e.dataset_build as Record<string, number>;
  const caveatKey = `ls_caveat_${e.caveat_id}`;
  const caveat = e.caveat_id && hasKey(caveatKey) ? t(caveatKey) : e.caveat;
  const sourceKey = `ls_source_${e.source_id}`;
  const source = e.source_id && hasKey(sourceKey) ? t(sourceKey) : e.source;
  return (
    <section className="mt-5 rounded-xl border bg-background/60 p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <FlaskConical className="size-4 text-brand-cyan" aria-hidden /> {t("ls_detail_title", { language })}
      </h3>
      <p className="mt-2 text-muted-foreground">
        <b className="font-medium text-foreground">{t("ls_detail_source")}:</b> {source} <span className="font-mono text-xs">({e.file})</span>
      </p>
      <p className="mt-1 text-muted-foreground">
        {t("ls_detail_rows", {
          used: e.rows_used.toLocaleString(),
          scam: e.label_counts.scam.toLocaleString(),
          legit: e.label_counts.legit.toLocaleString(),
          skipped: e.rows_skipped_other_script.toLocaleString(),
          language,
        })}
      </p>
      {b?.excluded_in_training_split != null && (
        <p className="mt-1 text-muted-foreground">
          {t("ls_detail_excluded", {
            train: Number(b.excluded_in_training_split).toLocaleString(),
            near: Number(b.excluded_near_duplicate_of_training ?? 0).toLocaleString(),
          })}
        </p>
      )}
      <div className="mt-3 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead><span className="sr-only">{t("ls_col_test_set")}</span></TableHead>
              <TableHead className="text-right">{t("m_f1")}</TableHead>
              <TableHead className="text-right">{t("m_precision")}</TableHead>
              <TableHead className="text-right">{t("m_recall")}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t("m_confusion")}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">n</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <ScoreLine label={t("ls_detail_via", { language })} s={e.metrics} />
            <ScoreLine label={t("ls_detail_compare")} s={e.english_baseline?.metrics} />
          </TableBody>
        </Table>
      </div>
      {e.english_baseline && <p className="mt-2 text-xs text-muted-foreground">{t("ls_detail_compare_note")}</p>}
      {caveat && (
        <p className="mt-3 rounded-lg border border-warn/30 bg-warn-soft p-3 text-sm">
          <b className="font-semibold text-warn">{t("caveat")}:</b> {caveat}
        </p>
      )}
      <p className="mt-2 font-mono text-xs text-muted-foreground">
        {t("ls_detail_meta", { t: e.threshold, model: e.model_version, date: e.evaluated_at.slice(0, 10) })}
        {e.translator ? ` · ${e.translator}` : ""}
      </p>
    </section>
  );
}
