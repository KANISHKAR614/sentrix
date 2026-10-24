// Every UI string lives in /locales/{lang}.json; en.json is the source of truth.
// Generated analysis text is rendered from the same files (lib/render.ts), never machine-translated live.
import en from "@/locales/en.json";
import type { Lang } from "@/lib/locales";

export type { Lang } from "@/lib/locales";
export type TKey = keyof typeof en;
export type Dict = Record<TKey, string>;

// English ships with the page; the other languages load on first use.
// The Dict return type makes the build fail if a locale file is missing a key.
const LOADERS: Record<Exclude<Lang, "en">, () => Promise<{ default: Dict }>> = {
  ta: () => import("@/locales/ta.json"),
  kn: () => import("@/locales/kn.json"),
  hi: () => import("@/locales/hi.json"),
  ml: () => import("@/locales/ml.json"),
  te: () => import("@/locales/te.json"),
};

const loaded: Partial<Record<Lang, Dict>> = { en };

export function getDict(lang: Lang): Dict | undefined {
  return loaded[lang];
}

export async function loadDict(lang: Lang): Promise<Dict> {
  const have = loaded[lang];
  if (have) return have;
  const d = (await LOADERS[lang as Exclude<Lang, "en">]()).default;
  loaded[lang] = d;
  return d;
}

/** "source" for English, otherwise the locale file's _reviewStatus ("machine-drafted" | "reviewed"). */
export async function reviewStatus(lang: Lang): Promise<string> {
  if (lang === "en") return "source";
  const d = (await loadDict(lang)) as Dict & { _reviewStatus?: string };
  return d._reviewStatus ?? "machine-drafted";
}

export function hasKey(key: string): key is TKey {
  return key in en;
}

export function format(template: string, vars?: Record<string, string | number>): string {
  let s = template;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function translate(dict: Dict | undefined, key: TKey, vars?: Record<string, string | number>): string {
  return format(dict?.[key] || en[key] || key, vars);
}
