"use client";

import { ArrowRightLeft, Calculator } from "lucide-react";
import { SectionCard, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Metrics, PipelineStage, Scores } from "@/lib/api";
import { type TKey, hasKey } from "@/lib/i18n";

const SETS = ["english_test", "hindi_test", "indian_ham"] as const;
const STAGES = ["before", "after_scoring", "after_translate_train"] as const;
const SMALL_SET = 50; // below this an FP rate is flagged as unreliable

const isScores = (m: PipelineStage["metrics"]): m is Scores => "confusion_matrix" in m;

/** Full-pipeline before/after table – every number from /api/metrics (models/pipeline_eval.json). */
export function PipelineEval({ m }: { m: Metrics }) {
  const { t } = useLang();
  const pe = m.pipeline_eval ?? {};
  return (
    <SectionCard title={t("pe_title")} subtitle={t("pe_sub")} icon={ArrowRightLeft} summary={t("m_sum_pipeline")}>
      <div className="space-y-6">
        {SETS.map((set) => {
          const stages = pe[set]?.stages ?? {};
          const rows = STAGES.filter((s) => stages[s] && isScores(stages[s].metrics));
          const label = t(`pe_set_${set}` as TKey);
          if (set === "indian_ham" && rows.length === 0) {
            return (
              <div key={set}>
                <h3 className="text-sm font-semibold">{label}</h3>
                <p className="mt-1 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{t("pe_ham_empty")}</p>
              </div>
            );
          }
          if (rows.length === 0) return null;
          const n = stages[rows[0]].rows_used;
          return (
            <div key={set}>
              <h3 className="text-sm font-semibold">
                {label} <span className="font-normal text-muted-foreground">· n = {n.toLocaleString()}</span>
              </h3>
              {set === "indian_ham" && n < SMALL_SET && <p className="mt-1 text-xs text-warn">{t("pe_ham_small", { n })}</p>}
              <div className="mt-2 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("pe_stage")}</TableHead>
                      {set === "indian_ham" ? (
                        <>
                          <TableHead className="text-right">{t("pe_fp_rate")}</TableHead>
                          <TableHead className="text-right">{t("pe_fp")}</TableHead>
                        </>
                      ) : (
                        <>
                          <TableHead className="text-right">{t("m_f1")}</TableHead>
                          <TableHead className="text-right">{t("m_precision")}</TableHead>
                          <TableHead className="text-right">{t("m_recall")}</TableHead>
                          <TableHead className="text-right">{t("pe_fp")}</TableHead>
                          <TableHead className="text-right">{t("pe_missed")}</TableHead>
                        </>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((s) => {
                      const st = stages[s];
                      const sc = st.metrics as Scores;
                      const [[, fp], [fn]] = sc.confusion_matrix;
                      return (
                        <TableRow key={s}>
                          <TableCell className="min-w-40 whitespace-normal">
                            {t(`pe_stage_${s}` as TKey)}
                            <span className="block font-mono text-[11px] text-muted-foreground">{st.model_version}</span>
                          </TableCell>
                          {set === "indian_ham" ? (
                            <>
                              <TableCell className="text-right font-semibold tabular-nums">{pct(st.fp_rate)}</TableCell>
                              <TableCell className="text-right tabular-nums">{fp}</TableCell>
                            </>
                          ) : (
                            <>
                              <TableCell className="text-right font-semibold tabular-nums">{pct(sc.f1)}</TableCell>
                              <TableCell className="text-right tabular-nums">{pct(sc.precision)}</TableCell>
                              <TableCell className="text-right tabular-nums">{pct(sc.recall)}</TableCell>
                              <TableCell className="text-right tabular-nums">{fp}</TableCell>
                              <TableCell className="text-right tabular-nums">{fn}</TableCell>
                            </>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

const RULE_ROWS: { key: string; label: TKey; upTo?: boolean }[] = [
  { key: "url_risk_max", label: "sr_url_risk", upTo: true },
  { key: "official_link", label: "sr_official" },
  { key: "brand_mismatch", label: "sr_mismatch" },
  { key: "sender_dlt", label: "sr_dlt" },
  { key: "sender_mobile_claim", label: "sr_mobile" },
  { key: "shortener_word", label: "sr_shortener_word" },
  { key: "whatsapp_claim", label: "sr_whatsapp" },
];

/** The scoring rule, with the weights the API actually uses. */
export function ScoringRule({ m }: { m: Metrics }) {
  const { t } = useLang();
  const w = m.scoring?.weights;
  if (!w) return null;
  const sign = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
  return (
    <SectionCard title={t("sr_title")} icon={Calculator} summary={t("m_sum_rule")}>
      <p className="text-sm text-muted-foreground">{t("sr_text")}</p>
      <Table className="mt-3">
        <TableHeader>
          <TableRow>
            <TableHead>{t("sr_col_adj")}</TableHead>
            <TableHead className="text-right">{t("sr_col_pts")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {RULE_ROWS.filter((r) => r.key in w && hasKey(r.label)).map((r) => (
            <TableRow key={r.key}>
              <TableCell className="whitespace-normal">{t(r.label)}</TableCell>
              <TableCell className={`whitespace-nowrap text-right font-semibold tabular-nums ${w[r.key] < 0 ? "text-safe" : "text-scam"}`}>
                {r.upTo ? t("sr_up_to", { n: sign(w[r.key]) }) : sign(w[r.key])}
              </TableCell>
            </TableRow>
          ))}
          {"shortener_floor" in w && (
            <TableRow>
              <TableCell className="whitespace-normal">{t("sr_shortener_floor")}</TableCell>
              <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-scam">≥ {w.shortener_floor}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </SectionCard>
  );
}
