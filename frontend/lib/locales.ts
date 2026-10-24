// The six interface languages: native name for the picker, and the Unicode block used to detect each script.
export const LANGS = ["en", "ta", "kn", "hi", "ml", "te"] as const;
export type Lang = (typeof LANGS)[number];

export const NATIVE_NAME: Record<Lang, string> = {
  en: "English",
  ta: "தமிழ்",
  kn: "ಕನ್ನಡ",
  hi: "हिन्दी",
  ml: "മലയാളം",
  te: "తెలుగు",
};

export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);

// Same ranges and threshold as the backend (app/script_detect.py).
const SCRIPT: [Exclude<Lang, "en">, RegExp][] = [
  ["ta", /[஀-௿]/],
  ["kn", /[ಀ-೿]/],
  ["hi", /[ऀ-ॿ]/],
  ["ml", /[ഀ-ൿ]/],
  ["te", /[ఀ-౿]/],
];
const URLISH = /(?:https?:\/\/|www\.)\S+/gi;

const MIN_SCRIPT_SHARE = 0.3;

/** Dominant Indic script when it makes up at least 30% of the letters (URLs ignored), otherwise English. */
export function detectScript(text: string): Lang {
  const counts = new Map<Lang, number>();
  let letters = 0;
  for (const c of text.replace(URLISH, " ")) {
    const hit = SCRIPT.find(([, re]) => re.test(c));
    if (hit) {
      counts.set(hit[0], (counts.get(hit[0]) ?? 0) + 1);
      letters += 1;
    } else if (/\p{L}/u.test(c)) letters += 1;
  }
  let best: Lang = "en";
  let max = 0;
  for (const [lang, n] of counts) if (n > max) [best, max] = [lang, n];
  return letters && max / letters >= MIN_SCRIPT_SHARE ? best : "en";
}
