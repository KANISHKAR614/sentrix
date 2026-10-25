"use client";

import { Copy, FileDown, FileText, Loader2, NotebookPen } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { SectionCard, pct } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { ApiError, type AnalyzeResult, exportObsidian } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { apiErrorText, categoryText, evidenceDetail, evidenceLabel, explanation, reportSummary, verdictText } from "@/lib/render";
import { simpleMessage } from "@/lib/simple";
import { site } from "@/lib/site";

const VERDICT_HEX = { scam: "#e11d48", suspicious: "#b45309", safe: "#047857" };
const FOOTER_PT = 36; // space kept free at the bottom of each PDF page for the page number

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportCard({ r }: { r: AnalyzeResult }) {
  const { t, lang } = useLang();
  const printRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"pdf" | "obsidian" | null>(null);

  const simple = simpleMessage(r);
  const reasonText = (x: (typeof simple.reasons)[number]) =>
    t(x.key, { ...x.vars, ...(x.vars.who ? { who: categoryText(t, x.vars.who) } : {}) });
  const plain = () =>
    [
      `SENTRIX – ${t("report_title")} · ${site.author.name}`,
      t(simple.headline),
      `${t("simple_level")}: ${t(`simple_level_${simple.level}` as TKey)}`,
      `${t("simple_why")} ${simple.reasons.map(reasonText).join(" ")}`,
      `${t("simple_what")} ${simple.actions.map((k) => t(k)).join(" ")}`,
      ...(simple.help ? [t("simple_help")] : []),
      "",
      `— ${t("simple_tech")} —`,
      `${t("verdict_card")}: ${verdictText(t, r.verdict)} (${pct(r.probability)})`,
      "",
      `${t("report_summary")}: ${reportSummary(t, r)}`,
      "",
      `${t("report_masked")}:`,
      r.report.masked_text,
      "",
      `${t("evidence")}:`,
      ...r.evidence.map((e) => `- ${evidenceLabel(t, e)}: ${evidenceDetail(t, e, r)}`),
      "",
      `${t("report_model_version")}: ${r.model_version} · ${t("report_data_source")}: ${r.data_source}`,
      `${t("disclaimer")}: ${t("disclaimer_text")}`,
    ].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plain());
      toast.success(t("report_copied"));
    } catch {
      toast.error(t("export_failed"));
    }
  };

  const pdf = async () => {
    if (!printRef.current) return;
    setBusy("pdf");
    try {
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      await document.fonts.ready;
      const node = printRef.current;
      const img = await toJpeg(node, { pixelRatio: 2, quality: 0.9, backgroundColor: "#ffffff", cacheBust: true });
      const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const usable = pageH - FOOTER_PT;
      const imgH = (node.offsetHeight * pageW) / node.offsetWidth;
      let y = 0;
      while (y < imgH) {
        if (y > 0) doc.addPage();
        doc.addImage(img, "JPEG", 0, -y, pageW, imgH, "report", "FAST");
        y += usable;
      }
      // page numbers in a clean strip at the bottom of every page
      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) {
        doc.setPage(i);
        doc.setFillColor(255, 255, 255);
        doc.rect(0, usable, pageW, FOOTER_PT, "F");
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text(`SENTRIX · ${site.author.name}`, 48, pageH - 14);
        doc.text(`${i} / ${n}`, pageW - 48, pageH - 14, { align: "right" });
      }
      doc.save(`sentrix-report-${r.id}-${lang}.pdf`);
      toast.success(t("report_pdf_done"));
    } catch {
      toast.error(t("export_failed"));
    } finally {
      setBusy(null);
    }
  };

  const obsidian = async () => {
    setBusy("obsidian");
    try {
      // Obsidian notes are built on the server, which has en/ta templates; other languages export in English
      const { blob, filename } = await exportObsidian(r, lang === "ta" ? "ta" : "en");
      download(blob, filename);
      toast.success(t("report_obsidian_done"));
    } catch (e) {
      toast.error(e instanceof ApiError ? apiErrorText(t, e.body, lang) : t("err_network"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SectionCard title={t("report_title")} icon={FileText}>
      <div className="space-y-4">
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">{t("report_summary")}</h3>
          <p className="mt-1 text-sm leading-relaxed">{reportSummary(t, r)}</p>
        </div>
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">{t("report_masked")}</h3>
          <blockquote className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl border bg-muted/50 p-3 font-mono text-xs leading-relaxed">
            {r.report.masked_text}
          </blockquote>
        </div>
        <p className="text-xs text-muted-foreground">
          <b className="font-medium">{t("disclaimer")}:</b> {t("disclaimer_text")}
        </p>
        <div className="flex flex-wrap gap-2 pt-1 [&_button]:h-auto [&_button]:min-h-10 [&_button]:whitespace-normal">
          <Button variant="outline" className="h-10 rounded-xl px-4" onClick={copy}>
            <Copy /> {t("report_copy")}
          </Button>
          <Button variant="outline" className="h-10 rounded-xl px-4" onClick={pdf} disabled={busy !== null}>
            {busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileDown />} {t("report_pdf")}
          </Button>
          <Button className="h-10 rounded-xl px-4" onClick={obsidian} disabled={busy !== null}>
            {busy === "obsidian" ? <Loader2 className="animate-spin" /> : <NotebookPen />} {t("report_obsidian")}
          </Button>
        </div>
      </div>

      {/* Off-screen, fixed light palette for the PDF render */}
      <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px]">
        <div ref={printRef} lang={lang} style={{ width: 794, padding: 48, background: "#ffffff", color: "#0f172a", fontFamily: "inherit" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "3px solid #0e7490", paddingBottom: 16 }}>
            <div>
              <div style={{ fontSize: 26, fontWeight: 700, color: "#0f172a" }}>
                SENTR<span style={{ color: "#0891b2" }}>IX</span>
              </div>
              <div style={{ fontSize: 12, color: "#475569" }}>{t("brand_tagline")}</div>
            </div>
            <div style={{ textAlign: "right", fontSize: 12, color: "#475569" }}>
              {t("report_title")} · {r.id}
              <br />
              {t("report_generated")}: {r.created_at.replace("T", " ").slice(0, 16)} UTC
              <br />
              {site.author.name}
            </div>
          </div>
          {/* the plain-language explanation first */}
          <div style={{ marginTop: 24, padding: 20, borderRadius: 12, background: "#f8fafc", borderLeft: `6px solid ${VERDICT_HEX[r.verdict]}` }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: VERDICT_HEX[r.verdict] }}>{t(simple.headline)}</div>
            <div style={{ marginTop: 6, fontSize: 13, color: "#475569" }}>
              {t("simple_level")}: <b>{t(`simple_level_${simple.level}` as TKey)}</b>
            </div>
            <div style={{ marginTop: 14, fontSize: 13, fontWeight: 600 }}>{t("simple_why")}</div>
            <ul style={{ fontSize: 14, lineHeight: 1.7, paddingLeft: 18, listStyle: "disc" }}>
              {simple.reasons.map((x) => <li key={x.key}>{reasonText(x)}</li>)}
            </ul>
            <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600 }}>{t("simple_what")}</div>
            <ul style={{ fontSize: 14, lineHeight: 1.7, paddingLeft: 18, listStyle: "disc" }}>
              {simple.actions.map((k) => <li key={k}>{t(k)}</li>)}
            </ul>
            {simple.help && <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: "#e11d48" }}>{t("simple_help")}</div>}
          </div>
          <h2 style={{ marginTop: 28, fontSize: 16, fontWeight: 700, borderBottom: "1px solid #e2e8f0", paddingBottom: 6 }}>{t("simple_tech")}</h2>
          <div style={{ marginTop: 16, padding: 16, borderRadius: 12, background: "#f8fafc" }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: VERDICT_HEX[r.verdict] }}>
              {verdictText(t, r.verdict)} · {pct(r.probability)}
            </div>
            <div style={{ marginTop: 6, fontSize: 14, lineHeight: 1.6 }}>{explanation(t, r)}</div>
            <div style={{ marginTop: 6, fontSize: 11, color: "#475569" }}>{t("gauge_label")}</div>
          </div>
          <h2 style={{ marginTop: 24, fontSize: 15, fontWeight: 600 }}>{t("report_summary")}</h2>
          <p style={{ fontSize: 13, lineHeight: 1.7 }}>{reportSummary(t, r)}</p>
          <h2 style={{ marginTop: 20, fontSize: 15, fontWeight: 600 }}>{t("report_masked")}</h2>
          <div style={{ fontSize: 12, lineHeight: 1.6, padding: 12, background: "#f8fafc", borderRadius: 8, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
            {r.report.masked_text}
          </div>
          <h2 style={{ marginTop: 20, fontSize: 15, fontWeight: 600 }}>{t("evidence")}</h2>
          <ul style={{ fontSize: 13, lineHeight: 1.7, paddingLeft: 18, listStyle: "disc" }}>
            {r.evidence.map((e) => (
              <li key={e.id}>
                <b>{evidenceLabel(t, e)}</b> – {evidenceDetail(t, e, r)}
              </li>
            ))}
          </ul>
          {r.urls.length > 0 && (
            <>
              <h2 style={{ marginTop: 20, fontSize: 15, fontWeight: 600 }}>{t("url_breakdown")}</h2>
              <ul style={{ fontSize: 12, lineHeight: 1.7, paddingLeft: 18, listStyle: "disc" }}>
                {r.urls.map((u) => (
                  <li key={u.id} style={{ wordBreak: "break-all" }}>
                    {u.url} – {t("url_probability")}: {pct(u.probability)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div style={{ marginTop: 28, paddingTop: 12, borderTop: "1px solid #e2e8f0", fontSize: 11, color: "#475569", lineHeight: 1.6 }}>
            {t("report_model_version")}: {r.model_version} · {t("report_data_source")}: {r.data_source}
            <br />
            {t("disclaimer")}: {t("disclaimer_text")}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
