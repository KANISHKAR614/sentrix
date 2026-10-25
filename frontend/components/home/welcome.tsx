"use client";

import { ArrowRight, ClipboardPaste, MessageSquareText, ScanSearch, ShieldCheck, ShoppingBag, SquareCheckBig, Square, Volume2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang } from "@/components/lang";
import { LogoMark, Wordmark } from "@/components/logo";
import { ThemeToggle } from "@/components/toggles";
import { Button } from "@/components/ui/button";
import type { TKey } from "@/lib/i18n";
import { LANGS, NATIVE_NAME } from "@/lib/locales";
import { site } from "@/lib/site";
import { speak, useVoiceStatus } from "@/lib/speech";
import { cn } from "@/lib/utils";

const CARDS: { href: string; icon: LucideIcon; label: TKey }[] = [
  { href: "/analyze", icon: MessageSquareText, label: "check_message_big" },
  { href: "/analyze?mode=shopping", icon: ShoppingBag, label: "check_shopping_big" },
  { href: "/safety-tips", icon: ShieldCheck, label: "w_card_safe" },
];
const STEPS: { icon: LucideIcon; label: TKey }[] = [
  { icon: ClipboardPaste, label: "hw_s1" },
  { icon: ScanSearch, label: "w_step2" },
  { icon: SquareCheckBig, label: "w_step3" },
];

/** "/" : a one-screen welcome for everyone, including people who can't read well. Language first, then three big choices. */
export function Welcome() {
  const { t, lang, setLang } = useLang();
  const voice = useVoiceStatus(lang);
  // which language is being read aloud; switching language ends it without any extra state juggling
  const [speakingLang, setSpeakingLang] = useState<string | null>(null);
  const speaking = speakingLang === lang;
  useEffect(() => () => window.speechSynthesis?.cancel(), [lang]);

  const toggleListen = () => {
    if (speaking) {
      window.speechSynthesis?.cancel();
      setSpeakingLang(null);
      return;
    }
    const lines = [t("hero_tagline"), t("w_promise"), t("check_message_big"), t("check_shopping_big"), t("w_card_safe"), t("hw_s1"), t("w_step2"), t("w_step3")].map((s) => s.replace(/\s·\s/g, ". "));
    setSpeakingLang(lang);
    speak(lines, lang, () => setSpeakingLang(null));
  };

  return (
    <div className="bg-hero-glow relative flex min-h-svh flex-col">
      <main id="content" className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-1.5 px-4 py-2 sm:gap-5 sm:py-4">
        <section aria-label={t("w_choose_lang")} className="w-full max-w-3xl">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {LANGS.map((l) => (
              <li key={l}>
                <button
                  type="button"
                  lang={l}
                  aria-pressed={lang === l}
                  onClick={() => setLang(l)}
                  className={cn(
                    "h-12 w-full rounded-xl border-2 px-1 text-lg font-semibold transition-colors sm:h-14",
                    lang === l ? "border-primary bg-primary text-primary-foreground" : "border-foreground/25 bg-card text-foreground hover:border-primary",
                  )}
                >
                  {NATIVE_NAME[l]}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="relative w-full max-w-3xl text-center">
          <ThemeToggle className="absolute top-0 right-0 size-12" />
          <h1 className="flex items-center justify-center gap-3 text-4xl leading-10 font-semibold tracking-[-0.02em] sm:text-display">
            <LogoMark className="size-9 sm:size-14" />
            <Wordmark />
          </h1>
          <p className="mt-1 text-lg leading-snug text-foreground/80 sm:mt-2 sm:text-xl">{t("hero_tagline")}</p>
        </div>

        <div className="flex w-full max-w-xl flex-col items-center gap-1.5 text-center sm:gap-2">
          <p className="text-lg leading-snug font-medium sm:text-2xl">{t("w_promise")}</p>
          <Button type="button" variant="outline" className="h-12 gap-2 rounded-full px-5 text-lg" disabled={voice !== "yes"} onClick={toggleListen} aria-pressed={speaking}>
            {speaking ? <Square className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
            {t(speaking ? "w_stop" : "w_listen")}
          </Button>
          {voice === "no" && <p role="status" className="w-full text-center text-sm text-foreground/80">{t("w_voice_missing", { language: NATIVE_NAME[lang] })}</p>}
        </div>

        <ul aria-label={t("w_cards_label")} className="grid w-full max-w-4xl grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4">
          {CARDS.map((c) => (
            <li key={c.href}>
              <Link href={c.href} className="flex min-h-12 items-center gap-3 rounded-2xl border-2 border-foreground/25 bg-card px-3 py-1 transition-colors hover:border-primary sm:min-h-36 sm:flex-col sm:justify-center sm:gap-3 sm:p-5 sm:text-center">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-brand-cyan sm:size-16 sm:rounded-2xl"><c.icon className="size-5 sm:size-9" aria-hidden /></span>
                <span className="min-w-0 text-lg leading-snug font-semibold sm:text-xl">{t(c.label)}</span>
                <ArrowRight className="ml-auto size-5 sm:hidden" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>

        <ol aria-label={t("w_steps_label")} className="grid w-full max-w-4xl grid-cols-3 gap-2 sm:gap-4">
          {STEPS.map((s, i) => (
            <li key={s.label} className="flex min-w-0 flex-col items-center gap-0.5 text-center sm:flex-row sm:justify-center sm:gap-3">
              <span className="flex items-center gap-1 text-brand-cyan"><s.icon className="size-6 sm:size-7" aria-hidden /><span aria-hidden className="text-lg font-semibold">{i + 1}</span></span>
              <span className="min-w-0 text-base leading-tight font-medium sm:text-lg sm:leading-snug">{t(s.label)}</span>
            </li>
          ))}
        </ol>

        <Button asChild className="h-14 w-full max-w-md rounded-2xl text-xl font-semibold shadow-glow sm:h-16">
          <Link href="/analyze">{t("nav_try")} <ArrowRight className="size-6" aria-hidden /></Link>
        </Button>
      </main>
      <footer className="px-4 pb-2 text-center text-sm leading-snug text-foreground/70">
        <p>{t("w_free_line")}</p>
        <p>{t("footer_project_line")} · {site.author.name}</p>
      </footer>
    </div>
  );
}
