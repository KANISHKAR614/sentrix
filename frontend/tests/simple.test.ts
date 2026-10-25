import { describe, expect, it } from "vitest";
import en from "@/locales/en.json";
import hi from "@/locales/hi.json";
import kn from "@/locales/kn.json";
import ml from "@/locales/ml.json";
import ta from "@/locales/ta.json";
import te from "@/locales/te.json";
import type { Evidence } from "@/lib/api";
import { BANNED_WORDS, MAX_REASONS, messageRisk, shoppingRisk, simpleMessage, simpleShopping } from "@/lib/simple";
import { messageResult, shoppingResult } from "./fixtures";

const LOCALES: Record<string, Record<string, string>> = { en, ta, kn, hi, ml, te };
const simpleKeys = Object.keys(en).filter((k) => k.startsWith("simple_"));
const ev = (kind: string, terms: string[] = []): Evidence =>
  ({ id: `ev:${kind}`, kind, label_en: "", label_ta: "", detail_en: "", detail_ta: "", source: "message", terms });

describe("plain-language writing rules", () => {
  it.each(Object.keys(LOCALES))("no technical words in the simple layer (%s)", (lang) => {
    for (const k of simpleKeys) {
      const text = LOCALES[lang][k].toLowerCase();
      for (const w of BANNED_WORDS) expect(text, `${lang}.${k}`).not.toMatch(new RegExp(`(^|[^a-z])${w}([^a-z]|$)`));
    }
  });

  it("English reasons and actions are at most 12 words", () => {
    // simple_help (the 1930 line) is the author's exact wording and is allowed to be longer
    for (const k of simpleKeys.filter((x) => /^simple_(r|g|s|a)_/.test(x))) {
      const filled = en[k as keyof typeof en].replace(/\{q\}/g, '"KYC"').replace(/\{[a-z]+\}/g, "Puma");
      expect(filled.split(/\s+/).length, k).toBeLessThanOrEqual(12);
    }
  });
});

describe("simpleMessage", () => {
  const scam = {
    ...messageResult,
    urls: [{ id: "url:x", url: "http://x", domain: "x", probability: 0.9, features: {}, evidence: [] }],
    evidence: [ev("urgency", ["today"]), ev("credentials", ["KYC"]), ev("threat", ["blocked"]), ev("money", ["prize"]),
      ev("url_shortener"), ev("model_terms", ["Your", "now", "call"])],
  };

  it("gives at most 3 reasons, never the model's stop-words", () => {
    const s = simpleMessage(scam);
    expect(s.reasons.length).toBe(MAX_REASONS);
    const vars = JSON.stringify(s.reasons.map((r) => r.vars));
    expect(vars).not.toMatch(/"Your"|"now"|"call"/);
    expect(s.headline).toBe("simple_h_scam_link");
    expect(s.actions[0]).toBe("simple_a_no_otp");
    expect(s.help).toBe(true);
    expect(simpleMessage({ ...scam, verdict: "suspicious", probability: 0.5 }).help).toBe(false);
  });

  it("quotes a real word only when it is short", () => {
    const s = simpleMessage({ ...scam, evidence: [ev("credentials", ["update your bank details here please"])] });
    expect(s.reasons[0].key).toBe("simple_r_credentials");
    expect(simpleMessage({ ...scam, evidence: [ev("credentials", ["KYC"])] }).reasons[0]).toMatchObject({ key: "simple_r_credentials_q", vars: { q: '"KYC"' } });
  });

  it("shows good signs for a safe message", () => {
    const s = simpleMessage({ ...messageResult, verdict: "safe", probability: 0.1, evidence: [ev("official_link", ["Jio", "jio.com"])] });
    expect(s.reasons).toEqual([expect.objectContaining({ key: "simple_g_official_link", tone: "good", vars: { brand: "Jio" } })]);
    expect(s.headline).toBe("simple_h_safe");
  });

  it("maps probabilities to risk words", () => {
    expect([0.95, 0.75, 0.5, 0.1].map(messageRisk)).toEqual(["very_high", "high", "medium", "low"]);
    expect([90, 65, 40, 0].map(shoppingRisk)).toEqual(["very_high", "high", "medium", "low"]);
  });
});

describe("simpleShopping", () => {
  it("explains a too-cheap brand item with payment red flags in plain words", () => {
    const s = simpleShopping(shoppingResult({ adjustments: [
      { kind: "price_impossible", points: 60, params: {} },
      { kind: "payment", points: 30, params: { flags: "upi_only,no_cod" } },
      { kind: "dm_to_order", points: 15, params: {} },
    ] }));
    expect(s.reasons.map((r) => r.key)).toEqual(["simple_s_too_cheap", "simple_s_fake_product", "simple_s_upi_only"]);
    expect(s.help).toBe(true);
    expect(s.reasons[0].vars.item).toBe("iPhone 17");
    expect(s.headline).toBe("simple_h_shop_fake");
  });

  it("says no warning signs for a clean offer", () => {
    const s = simpleShopping(shoppingResult({ verdict: "ok", score: 0, adjustments: [] }));
    expect(s.reasons.map((r) => r.key)).toEqual(["simple_s_none"]);
    expect(s.level).toBe("low");
  });
});

it("a careful shopping result does not show the 1930 help line", () => {
  expect(simpleShopping(shoppingResult({ verdict: "careful", score: 45 })).help).toBe(false);
});
