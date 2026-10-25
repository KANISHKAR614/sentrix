// EXTENSION POINT — OFF, not built.
//
// An optional local LLM (e.g. Ollama on http://localhost:11434) could rephrase the plain-language result in a more
// natural, personal way. Rules any implementation must follow:
//   * input is ONLY the SimpleResult below (verdict sentence key, risk level, reasons, actions) rendered in the user's
//     language: never the raw message, never anything that is not already evidence;
//   * the output may change wording, never facts: no new reasons, numbers, brands or links; on any doubt, fall back
//     to the template text;
//   * it runs locally (nothing leaves the machine) and is disabled unless NEXT_PUBLIC_REPHRASE=ollama is set.
// Until then `rephrase` is the identity function and the templates in locales/*.json are what users see.
import type { SimpleResult } from "@/lib/simple";

export interface Rephraser {
  rephrase(rendered: { headline: string; reasons: string[]; actions: string[] }, lang: string, simple: SimpleResult):
    Promise<{ headline: string; reasons: string[]; actions: string[] }>;
}

export const REPHRASE_ENABLED = false;

export const identityRephraser: Rephraser = { rephrase: async (rendered) => rendered };
