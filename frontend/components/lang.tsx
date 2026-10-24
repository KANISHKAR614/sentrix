"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { type Dict, type TKey, getDict, loadDict, translate } from "@/lib/i18n";
import { type Lang, isLang } from "@/lib/locales";

const STORAGE_KEY = "sentrix-lang";

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  /** pick the *_en or *_ta field of an API object (only for text that has no locale template) */
  pick: (obj: object, field: string) => string;
}

const Ctx = createContext<LangCtx | null>(null);

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [dict, setDict] = useState<Dict | undefined>(() => getDict("en"));

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage after hydration
      if (isLang(saved)) setLangState(saved);
    } catch {
      /* storage blocked: keep English */
    }
  }, []);

  // load the dictionary, then switch <html lang> together with the text so the right font applies
  useEffect(() => {
    let live = true;
    loadDict(lang)
      .then((d) => {
        if (!live) return;
        setDict(d);
        document.documentElement.lang = lang;
      })
      .catch(() => {
        /* chunk failed to load: stay on the current dictionary */
      });
    return () => {
      live = false;
    };
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<LangCtx>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => translate(dict, key, vars),
      pick: (obj, field) => {
        const o = obj as Record<string, unknown>;
        return String(o[`${field}_${lang}`] ?? o[`${field}_en`] ?? "");
      },
    }),
    [lang, setLang, dict],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLang must be used inside LangProvider");
  return c;
}
