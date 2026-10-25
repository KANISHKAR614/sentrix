import { useEffect, useState, useSyncExternalStore } from "react";
import { LANGS, type Lang } from "@/lib/locales";

/** BCP-47 tags the browser's voices use for each interface language. */
export const SPEECH_LOCALE: Record<Lang, string> = { en: "en-IN", ta: "ta-IN", kn: "kn-IN", hi: "hi-IN", ml: "ml-IN", te: "te-IN" };

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
const norm = (s: string) => s.replace("_", "-").toLowerCase();

/** A voice for the language: the India variant first, otherwise any voice of that language (Android reports ta_IN). */
export function pickVoice<V extends { lang: string }>(voices: V[], lang: Lang): V | undefined {
  const want = norm(SPEECH_LOCALE[lang]);
  return voices.find((v) => norm(v.lang) === want) ?? voices.find((v) => norm(v.lang).split("-")[0] === lang);
}

function subscribe(cb: () => void) {
  const s = synth();
  if (!s) return () => {};
  s.addEventListener("voiceschanged", cb);
  return () => s.removeEventListener("voiceschanged", cb);
}
// a comma list of the languages that have a voice; stable strings, so React can compare snapshots
function snapshot() {
  const s = synth();
  if (!s) return "unsupported";
  const have = LANGS.filter((l) => pickVoice(s.getVoices(), l));
  return have.length ? have.join(",") : "none";
}

/** "checking" until the browser has listed its voices (some load a moment after the page), then "yes" or "no". */
export function useVoiceStatus(lang: Lang): "checking" | "yes" | "no" {
  const snap = useSyncExternalStore(subscribe, snapshot, () => "checking");
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(id);
  }, []);
  if (snap === "checking" || (snap === "none" && !waited)) return "checking";
  return snap.split(",").includes(lang) ? "yes" : "no";
}

/** Read the lines one after another (long text is cut off by some browsers). Returns a function that stops it. */
export function speak(lines: string[], lang: Lang, onEnd: () => void): () => void {
  const s = synth();
  if (!s) {
    onEnd();
    return () => {};
  }
  s.cancel();
  const voice = pickVoice(s.getVoices(), lang);
  lines.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = SPEECH_LOCALE[lang];
    if (voice) u.voice = voice;
    u.rate = 0.9;
    if (i === lines.length - 1) u.onend = onEnd;
    u.onerror = onEnd;
    s.speak(u);
  });
  return () => s.cancel();
}
