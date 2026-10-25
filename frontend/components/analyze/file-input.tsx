"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileText, ImageIcon, Info, RefreshCw, UploadCloud, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type ExtractResult, type ExtractWarning, MAX_UPLOAD_MB, extractFile, getHealth } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { apiErrorText } from "@/lib/render";
import { cn } from "@/lib/utils";

export type FileKind = "file" | "screenshot";
const MAX_CHARS = 5000;

export interface ExtractionState {
  status: "idle" | "reading" | "done" | "error";
  fileName: string;
  previewUrl: string | null;
  result: ExtractResult | null;
  error: string | null;
}
const IDLE: ExtractionState = { status: "idle", fileName: "", previewUrl: null, result: null, error: null };

/** One file at a time. The File object and its preview live only in this browser tab's memory. */
export function useExtraction(onResult: (r: ExtractResult) => void, onReset: () => void) {
  const { t, lang } = useLang();
  const [state, setState] = useState<ExtractionState>(IDLE);
  const run = useRef(0);
  const urlRef = useRef<string | null>(null);

  const revoke = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);
  useEffect(() => revoke, [revoke]);

  const pick = useCallback(
    async (file: File, displayName?: string) => {
      const id = ++run.current;
      revoke();
      const fileName = displayName ?? file.name;
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        // refuse before uploading anything
        setState({ ...IDLE, status: "error", fileName, error: t("api_err_FILE_TOO_LARGE", { max_mb: MAX_UPLOAD_MB }) });
        return;
      }
      const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      urlRef.current = previewUrl;
      setState({ status: "reading", fileName, previewUrl, result: null, error: null });
      try {
        const result = await extractFile(file, lang);
        if (id !== run.current) return; // a newer file replaced this one
        setState((s) => ({ ...s, status: "done", result }));
        onResult(result);
      } catch (e) {
        if (id !== run.current) return;
        setState((s) => ({ ...s, status: "error", error: e instanceof ApiError ? apiErrorText(t, e.body, lang) : t("err_network") }));
      }
    },
    [lang, t, onResult, revoke],
  );

  const clear = useCallback(() => {
    run.current += 1;
    revoke();
    setState(IDLE);
    onReset();
  }, [onReset, revoke]);

  return { state, pick, clear };
}

/** A real <label> around a visually-hidden <input type=file>: keyboard, screen readers and drag-and-drop all work. */
function PickerLabel({ id, accept, onFile, className, children, disabled }: {
  id: string; accept: string; onFile: (f: File) => void; className?: string; children: React.ReactNode; disabled?: boolean;
}) {
  return (
    <>
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        className="peer sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = ""; // picking the same file again must fire again
        }}
      />
      <label htmlFor={id} className={cn("cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50", className)}>
        {children}
      </label>
    </>
  );
}

const acceptFor = (kind: FileKind) =>
  kind === "screenshot" ? "image/png,image/jpeg,image/webp" : ".txt,.eml,.pdf,text/plain,message/rfc822,application/pdf";

function DropZone({ kind, onFile }: { kind: FileKind; onFile: (f: File) => void }) {
  const { t } = useLang();
  const id = useId();
  const [over, setOver] = useState(false);
  const health = useQuery({ queryKey: ["health"], queryFn: getHealth, staleTime: 60_000 });
  const noOcr = kind === "screenshot" && health.data?.ocr_available === false;
  const Icon = kind === "screenshot" ? ImageIcon : FileText;
  return (
    <div className="mt-4 space-y-2">
      {noOcr && (
        <p role="note" className="flex gap-2 rounded-xl border border-warn/30 bg-warn-soft p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden /> <span>{t("ex_ocr_off")}</span>
        </p>
      )}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f && !noOcr) onFile(f);
        }}
        className={cn("flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors", over ? "border-brand-cyan bg-accent" : "bg-background")}
      >
        <Icon className="size-8 text-muted-foreground" aria-hidden />
        <p className="max-w-md text-sm font-medium">{t(kind === "screenshot" ? "ex_drop_shot" : "ex_drop_file")}</p>
        <PickerLabel id={id} accept={acceptFor(kind)} onFile={onFile} disabled={noOcr}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-4 py-2 text-sm font-medium shadow-xs transition-colors hover:bg-muted">
          <UploadCloud className="size-4" aria-hidden /> {t("ex_choose")}
        </PickerLabel>
        <p className="max-w-md text-xs text-muted-foreground">{t(kind === "screenshot" ? "ex_limits_shot" : "ex_limits_file", { max_mb: MAX_UPLOAD_MB })}</p>
        {kind === "screenshot" && <p className="max-w-md text-xs text-muted-foreground">{t("ex_paste_tip")}</p>}
      </div>
    </div>
  );
}

const WARNING_TEXT: Record<ExtractWarning, { key: TKey; tone: "warn" | "info" }> = {
  LOW_CONFIDENCE: { key: "ex_low_conf", tone: "warn" },
  TRUNCATED: { key: "ex_truncated", tone: "warn" },
  PDF_PAGE_LIMIT: { key: "ex_pdf_limit", tone: "info" },
  ROTATION_FIXED: { key: "ex_rotated", tone: "info" },
  OCR_LANG_PACK_MISSING: { key: "ex_lang_pack_missing", tone: "warn" },
  OCR_UNAVAILABLE: { key: "ex_ocr_partial", tone: "warn" },
};
const SOURCE_KEY = { txt: "ex_src_txt", eml: "ex_src_eml", pdf: "ex_src_pdf", image: "ex_src_image" } as const;

/** Drop zone, then (after reading) the review box: raw extracted text the user can correct before analysis. */
export function ExtractPanel({ kind, ex, onFile, textField, error, idPrefix = "sx" }: {
  kind: FileKind;
  idPrefix?: string;
  ex: ReturnType<typeof useExtraction>;
  onFile: (f: File) => void;
  textField: React.ComponentProps<"textarea">;
  error?: string;
}) {
  const { t } = useLang();
  const again = useId();
  const { state } = ex;

  if (state.status === "idle") return <DropZone kind={kind} onFile={onFile} />;

  if (state.status === "reading")
    return (
      <div className="mt-4 space-y-3" aria-busy="true" role="status">
        <Skeleton className="h-32 rounded-xl" />
        <p className="text-sm text-muted-foreground">{t(kind === "screenshot" ? "prog_reading_shot" : "ex_reading")}</p>
      </div>
    );

  if (state.status === "error")
    return (
      <div className="mt-4 space-y-3">
        <div role="alert" className="flex gap-3 rounded-xl border border-scam/30 bg-scam-soft p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-scam" aria-hidden />
          <div className="min-w-0">
            {state.fileName && <div className="break-all font-mono text-xs text-muted-foreground">{state.fileName}</div>}
            <p className="mt-0.5">{state.error}</p>
          </div>
        </div>
        <PickerLabel id={again} accept={acceptFor(kind)} onFile={onFile}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-4 py-2 text-sm font-medium shadow-xs hover:bg-muted">
          <RefreshCw className="size-4" aria-hidden /> {t("ex_retry")}
        </PickerLabel>
      </div>
    );

  const r = state.result!;
  const chip = "inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground";
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn(chip, "break-all")}>{state.fileName}</span>
        <span className={chip}>
          {t(SOURCE_KEY[r.source_type])}
          {r.pages && r.pages > 1 ? ` · ${t("ex_pages", { n: r.pages })}` : ""}
        </span>
        {r.ocr_confidence != null && (
          <span className={cn(chip, r.low_confidence && "border-warn/40 text-warn")}>{t("ex_conf", { n: Math.round(r.ocr_confidence) })}</span>
        )}
        <span className="ml-auto flex gap-1">
          <PickerLabel id={again} accept={acceptFor(kind)} onFile={onFile}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
            <RefreshCw className="size-3.5" aria-hidden /> {t("ex_replace")}
          </PickerLabel>
          <Button type="button" variant="ghost" onClick={ex.clear} className="h-auto min-h-9 whitespace-normal rounded-lg px-3 py-1.5 text-xs text-muted-foreground">
            <X className="size-3.5" aria-hidden /> {t("ex_remove")}
          </Button>
        </span>
      </div>

      {r.warnings.length > 0 && (
        <ul className="space-y-2">
          {r.warnings.map((w) => {
            const info = WARNING_TEXT[w];
            if (!info) return null;
            const Icon = info.tone === "warn" ? AlertTriangle : Info;
            return (
              <li key={w} role={info.tone === "warn" ? "alert" : undefined}
                className={cn("flex gap-2 rounded-xl border p-3 text-sm", info.tone === "warn" ? "border-warn/30 bg-warn-soft" : "bg-muted/40")}>
                <Icon className={cn("mt-0.5 size-4 shrink-0", info.tone === "warn" && "text-warn")} aria-hidden />
                <span>{t(info.key, { max: MAX_CHARS.toLocaleString() })}</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        {state.previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the user's own file, never uploaded again
          <img src={state.previewUrl} alt={t("ex_preview_alt")} className="max-h-48 w-auto max-w-full shrink-0 self-start rounded-lg border object-contain sm:max-w-[40%]" />
        )}
        <div className="min-w-0 flex-1">
          <label htmlFor={`${idPrefix}-input`} className="block text-sm font-medium">{t("ex_text_label")}</label>
          <p id={`${idPrefix}-review-note`} className="mt-0.5 text-xs text-muted-foreground">{t("ex_review_note")}</p>
          <textarea
            id={`${idPrefix}-input`}
            {...textField}
            rows={6}
            aria-invalid={!!error}
            aria-describedby={error ? `${idPrefix}-err ${idPrefix}-review-note` : `${idPrefix}-review-note`}
            className="mt-2 block min-h-32 w-full resize-y rounded-xl border bg-background px-4 py-3 text-sm leading-relaxed shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-scam"
          />
        </div>
      </div>

      {r.removed.length > 0 && (
        <details className="rounded-xl border bg-muted/30 px-3 py-2 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{t("ex_removed", { n: r.removed.length })}</summary>
          <ul className="mt-2 flex flex-wrap gap-2">
            {r.removed.map((line, i) => (
              <li key={`${line}-${i}`} className="rounded-md bg-background px-2 py-1 font-mono text-xs">{line}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{t("ex_removed_note")}</p>
        </details>
      )}
    </div>
  );
}
