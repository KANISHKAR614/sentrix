// Checks every locale against en.json: same keys, same {placeholders}, and protected
// terms (SMS, URL, OTP, KYC, UPI, SENTRIX) kept in English wherever the English text uses them.
// Run: npm run check:locales
import fs from "node:fs";
import path from "node:path";

const dir = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "locales");
const KEEP = ["SMS", "URL", "OTP", "KYC", "UPI", "SENTRIX"];
const load = (l) => JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), "utf8"));
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

const en = load("en");
let errors = 0;
const fail = (msg) => {
  errors += 1;
  console.error("  " + msg);
};
for (const lang of ["ta", "kn", "hi", "ml", "te"]) {
  const d = load(lang);
  console.log(lang);
  if (d._reviewStatus !== "machine-drafted" && d._reviewStatus !== "reviewed") fail(`${lang}: missing _reviewStatus`);
  for (const k of Object.keys(en)) {
    if (!(k in d)) { fail(`${lang}: missing key ${k}`); continue; }
    if (typeof d[k] !== "string" || !d[k].trim()) fail(`${lang}: empty ${k}`);
    if (vars(en[k]) !== vars(d[k])) fail(`${lang}: placeholders differ in ${k}: "${vars(en[k])}" vs "${vars(d[k])}"`);
    for (const term of KEEP) if (new RegExp(`\\b${term}`).test(en[k]) && !d[k].includes(term)) fail(`${lang}: "${term}" not kept in ${k}`);
  }
  for (const k of Object.keys(d)) if (k !== "_reviewStatus" && !(k in en)) fail(`${lang}: extra key ${k}`);
}
if (errors) {
  console.error(`\n${errors} problem(s)`);
  process.exit(1);
}
console.log("\nall locales match en.json");
