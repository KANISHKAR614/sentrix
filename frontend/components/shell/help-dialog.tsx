"use client";

import { ExternalLink, KeyRound, Landmark, LifeBuoy, PhoneCall, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** "Report a scam / help": the 1930 helpline and cybercrime.gov.in, always one tap away. */
export function HelpDialog() {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-10 gap-2 rounded-full border-scam/40 px-3 text-scam hover:text-scam" aria-label={t("help_open")}>
          <LifeBuoy className="size-4" aria-hidden />
          <span className="hidden md:inline">{t("help_open")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">{t("help_title")}</DialogTitle>
          <DialogDescription>{t("help_call_d")}</DialogDescription>
        </DialogHeader>
        <Button asChild className="h-14 rounded-xl text-lg font-semibold">
          <a href="tel:1930"><PhoneCall className="size-5" aria-hidden /> {t("help_call")}</a>
        </Button>
        <ul className="space-y-3 text-base">
          <li>
            <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-3 rounded-lg underline-offset-4 hover:underline">
              <ExternalLink className="size-5 shrink-0 text-brand-cyan" aria-hidden /> {t("help_report")}
            </a>
          </li>
          <li className="flex gap-3"><Landmark className="mt-0.5 size-5 shrink-0 text-brand-cyan" aria-hidden /> {t("help_bank")}</li>
          <li className="flex gap-3"><KeyRound className="mt-0.5 size-5 shrink-0 text-brand-cyan" aria-hidden /> {t("simple_a_no_otp")}</li>
          <li>
            <Link href="/safety-tips" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg underline-offset-4 hover:underline">
              <ShieldCheck className="size-5 shrink-0 text-brand-cyan" aria-hidden /> {t("help_tips")}
            </Link>
          </li>
        </ul>
      </DialogContent>
    </Dialog>
  );
}
