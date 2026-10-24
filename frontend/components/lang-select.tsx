"use client";

import { ChevronDown, Languages } from "lucide-react";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LANGS, NATIVE_NAME, isLang } from "@/lib/locales";
import { cn } from "@/lib/utils";

export function LangSelect({ className, align = "end" }: { className?: string; align?: "start" | "end" }) {
  const { lang, setLang, t } = useLang();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className={cn("h-9 gap-1.5 rounded-full px-3", className)} aria-label={`${t("lang_label")}: ${NATIVE_NAME[lang]}`}>
          <Languages className="size-4 text-muted-foreground" aria-hidden />
          <span lang={lang}>{NATIVE_NAME[lang]}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-48">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t("lang_label")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={lang} onValueChange={(v) => isLang(v) && setLang(v)}>
          {LANGS.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={l} className="py-2 text-sm">
              {NATIVE_NAME[l]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
