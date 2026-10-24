"use client";

import { Flag, Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ApiError, type AnalyzeResult, type Verdict, sendFeedback } from "@/lib/api";
import { apiErrorText, verdictText } from "@/lib/render";
import { cn } from "@/lib/utils";

const VERDICTS: Verdict[] = ["scam", "suspicious", "safe"];

/** "Wrong result? Report it": sends the MASKED text, the verdict and the correction only after explicit consent. */
export function FeedbackDialog({ r }: { r: AnalyzeResult }) {
  const { t, lang } = useLang();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [correction, setCorrection] = useState<Verdict | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = (o: boolean) => {
    setOpen(o);
    if (!o) {
      setCorrection(null);
      setConsent(false);
    }
  };

  const submit = async () => {
    if (!correction || !consent) return;
    setBusy(true);
    try {
      await sendFeedback(r, correction);
      toast.success(t("fb_done"));
      reset(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? apiErrorText(t, e.body, lang) : t("err_network"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="h-auto min-h-9 whitespace-normal rounded-lg px-3 py-1.5 text-xs text-muted-foreground">
          <Flag className="size-3.5" aria-hidden /> {t("fb_button")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("fb_title")}</DialogTitle>
          <DialogDescription>{t("fb_desc")}</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("fb_question")}</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {VERDICTS.filter((v) => v !== r.verdict).map((v) => (
              <label
                key={v}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  correction === v && "border-primary bg-secondary",
                )}
              >
                <input type="radio" name={`${id}-c`} value={v} checked={correction === v} onChange={() => setCorrection(v)} className="accent-[var(--primary)]" />
                {verdictText(t, v)}
              </label>
            ))}
          </div>
        </fieldset>
        <label htmlFor={`${id}-consent`} className="flex cursor-pointer gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
          <input id={`${id}-consent`} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
          <span>{t("fb_consent")}</span>
        </label>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => reset(false)}>{t("fb_cancel")}</Button>
          <Button onClick={submit} disabled={!correction || !consent || busy}>
            {busy && <Loader2 className="animate-spin" />} {t("fb_submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
