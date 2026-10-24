"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FileText, ImageIcon, Languages, Link2, Loader2, MessageSquareText, ScanSearch, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ExtractPanel, useExtraction } from "@/components/analyze/file-input";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ExtractResult } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { NATIVE_NAME, detectScript } from "@/lib/locales";
import { cn } from "@/lib/utils";

export const MAX_CHARS = 5000;

export const SAMPLES: { key: TKey; mode: "message" | "url"; text: string }[] = [
  {
    key: "sample_kyc",
    mode: "message",
    text: "URGENT: Dear customer, your bank KYC expires today. Verify and update details immediately at http://secure-kyc-update.example/verify or your account will be blocked within 24 hours.",
  },
  {
    key: "sample_parcel",
    mode: "message",
    text: "Your parcel is on hold at our depot due to unpaid customs fee of Rs 49. Pay now at http://india-post-redelivery.example/pay to avoid return. Call 9876543210 for help.",
  },
  {
    key: "sample_tamil",
    mode: "message",
    text: "உங்கள் வங்கி கணக்கு முடக்கப்படும். உடனே இணைப்பை கிளிக் செய்யவும்: http://secure-kyc-update.example",
  },
  {
    key: "sample_genuine",
    mode: "message",
    text: "Hi, class is postponed to 3 PM tomorrow. Please bring your lab record.",
  },
];

export type Mode = "message" | "file" | "screenshot" | "url";
const isFileMode = (m: Mode) => m === "file" || m === "screenshot";

export function InputCard({ onSubmit, pending }: { onSubmit: (text: string, mode: Mode, sender: string) => void; pending: boolean }) {
  // optional sender as shown on the phone (DLT header or number): evidence for the score, not part of the text.
  // `auto` = it was read from a screenshot and not yet edited by the user.
  const [snd, setSnd] = useState({ value: "", auto: false });
  const sender = snd.value;
  const { t } = useLang();

  const schema = useMemo(
    () =>
      z
        .object({ text: z.string(), mode: z.enum(["message", "file", "screenshot", "url"]) })
        .superRefine((v, ctx) => {
          const s = v.text.trim();
          if (!s) ctx.addIssue({ code: "custom", path: ["text"], message: t("err_empty") });
          else if (s.length > MAX_CHARS) ctx.addIssue({ code: "custom", path: ["text"], message: t("err_long") });
          else if (v.mode === "url" && /\s/.test(s)) ctx.addIssue({ code: "custom", path: ["text"], message: t("err_url") });
        }),
    [t],
  );
  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { text: "", mode: "message" } });
  const text = useWatch({ control: form.control, name: "text" });
  const mode = useWatch({ control: form.control, name: "mode" });
  const err = form.formState.errors.text?.message;

  // file / screenshot: the extracted text lands in the same form field, where the user reviews and edits it
  const onExtracted = useCallback(
    (r: ExtractResult) => {
      form.setValue("text", r.text, { shouldValidate: false });
      form.clearErrors();
      // pre-fill the Sender field from the screenshot's header line, but never over something the user typed
      setSnd((prev) => (prev.value.trim() === "" || prev.auto ? { value: r.sender ?? "", auto: !!r.sender } : prev));
    },
    [form],
  );
  const onExtractReset = useCallback(() => {
    form.setValue("text", "", { shouldValidate: false });
    setSnd((prev) => (prev.auto ? { value: "", auto: false } : prev));
  }, [form]);
  const ex = useExtraction(onExtracted, onExtractReset);
  const filePending = isFileMode(mode) && ex.state.status !== "done";

  // only shown, never used to change the interface language
  const detected = mode !== "url" && !filePending && text.trim() ? detectScript(text) : null;

  // Ctrl+V with an image on the clipboard = a screenshot (a normal text paste is left alone)
  const { pick } = ex;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const img = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!img || e.clipboardData?.types.includes("text/plain")) return;
      e.preventDefault();
      form.setValue("mode", "screenshot");
      form.clearErrors();
      void pick(img, t("ex_pasted_name"));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [form, pick, t]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    if (filePending) {
      e.preventDefault();
      form.setError("text", { type: "custom", message: t("err_empty_file") });
      return;
    }
    return form.handleSubmit((v) => onSubmit(v.text.trim(), v.mode, sender))(e);
  };

  const applySample = (s: (typeof SAMPLES)[number]) => {
    form.setValue("mode", s.mode);
    form.setValue("text", s.text, { shouldValidate: false });
    form.clearErrors();
    onSubmit(s.text, s.mode, sender);
  };

  const field = form.register("text");

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={mode} onValueChange={(v) => { form.setValue("mode", v as Mode); form.clearErrors(); }}>
          <TabsList className="h-auto min-h-10 flex-wrap rounded-xl group-data-horizontal/tabs:h-auto">
            <TabsTrigger value="message" className="h-auto min-h-8 whitespace-normal rounded-lg px-3">
              <MessageSquareText /> {t("tab_message")}
            </TabsTrigger>
            <TabsTrigger value="file" className="h-auto min-h-8 whitespace-normal rounded-lg px-3">
              <FileText /> {t("tab_file")}
            </TabsTrigger>
            <TabsTrigger value="screenshot" className="h-auto min-h-8 whitespace-normal rounded-lg px-3">
              <ImageIcon /> {t("tab_screenshot")}
            </TabsTrigger>
            <TabsTrigger value="url" className="h-auto min-h-8 whitespace-normal rounded-lg px-3">
              <Link2 /> {t("tab_url")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-3">
          {detected && (
            <span title={t("detect_chip_title")} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <Languages className="size-3.5 text-brand-cyan" aria-hidden />
              {t("detect_chip", { lang: NATIVE_NAME[detected] })}
            </span>
          )}
          {!filePending && (
            <span className={cn("text-xs tabular-nums", text.length > MAX_CHARS ? "text-scam" : "text-muted-foreground")} aria-live="polite">
              {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} {t("chars")}
            </span>
          )}
        </div>
      </div>

      {isFileMode(mode) ? (
        <ExtractPanel kind={mode as "file" | "screenshot"} ex={ex} onFile={(f) => void ex.pick(f)} textField={field} error={err} />
      ) : (
        <>
        <label htmlFor="sx-input" className="mt-4 block text-sm font-medium">
          {mode === "message" ? t("input_label_message") : t("input_label_url")}
        </label>
        {mode === "message" ? (
          <textarea
            id="sx-input"
            {...field}
            rows={5}
            placeholder={t("input_ph_message")}
            aria-invalid={!!err}
            aria-describedby={err ? "sx-input-err" : undefined}
            className="mt-2 block min-h-32 w-full resize-y rounded-xl border bg-background px-4 py-3 text-sm leading-relaxed shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-scam"
          />
        ) : (
          <input
            id="sx-input"
            {...field}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("input_ph_url")}
            aria-invalid={!!err}
            aria-describedby={err ? "sx-input-err" : undefined}
            className="mt-2 block h-12 w-full rounded-xl border bg-background px-4 font-mono text-sm shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-scam"
          />
        )}
        </>
      )}
      <div className="mt-3 grid gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,18rem)] sm:items-center">
        <label htmlFor="sx-sender" className="text-sm font-medium">
          {t("sender_label")}
        </label>
        <input
          id="sx-sender"
          value={sender}
          onChange={(e) => setSnd({ value: e.target.value, auto: false })}
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("sender_ph")}
          aria-describedby="sx-sender-note"
          className="block h-10 w-full rounded-xl border bg-background px-3 font-mono text-sm shadow-xs outline-none transition-colors placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
        />
        <p id="sx-sender-note" className="text-xs text-muted-foreground sm:col-span-2">
          {snd.auto && <b className="mr-1 font-medium text-foreground">{t("ex_sender_auto")}</b>}
          {t("sender_note")}
        </p>
      </div>
      <p id="sx-input-err" role="alert" className="mt-1.5 min-h-5 text-sm text-scam">
        {err}
      </p>

      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className={cn(isFileMode(mode) && "hidden")}>
          <div className="mb-2 text-xs font-medium text-muted-foreground">{t("samples")}</div>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <button
                key={s.key}
                type="button"
                disabled={pending}
                onClick={() => applySample(s)}
                className="rounded-full border bg-background px-3 py-1.5 text-xs font-medium transition-colors hover:border-brand-cyan hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
              >
                {t(s.key)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-xl px-4" disabled={(!text && ex.state.status === "idle") || pending} onClick={() => { ex.clear(); form.reset({ text: "", mode }); }}>
            <X /> {t("clear")}
          </Button>
          <Button type="submit" className="h-auto min-h-11 min-w-40 whitespace-normal rounded-xl px-6 py-2 text-base" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <ScanSearch />}
            {pending ? t("analyzing") : t("analyze_btn")}
          </Button>
        </div>
      </div>
    </form>
  );
}
