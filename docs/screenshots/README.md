# Screenshots

Taken with a headless Chromium against the local dev servers (dark theme). All inputs are demo texts, not real messages.

* `before/` — the app before the Phase 4 redesign (2026-10-25), 1440 and 375 px wide.
* `step1/` — Phase 4 step 1: separate Message / Shopping offer states.
* `step2/` — Phase 4 step 2: plain-language results (English, Hindi; KYC scam, Jio reminder, shopping offers).
* `step3/` — Phase 4 step 3: threat graph (simple and full views).
* `step4/` — Phase 4 step 4: redesign, every page at 1440 and 375 px.
* `after/` — Phase 4 finished (step 5 QA): every page at 1440 and 375 px (dark), home and analyze in light, plus Tamil and Malayalam checks. Compare with `before/`.

## Phase 4 QA (2026-10-25)

Checked on the production build:

* No sideways scroll at 375, 768, 1024, 1440 and 1920 px, light and dark, on every page.
* All six languages checked at 375 and 1440 px.
* Home fits one screen at 1440×900 in all six languages, and at 1920×1080.
* No console errors. The only one logged is the expected 404 on the not-found page.
* Keyboard: skip link, visible focus rings and Ctrl+Enter to analyse. The mobile menu traps focus and closes on Esc.

Lighthouse 12.8 scores (Performance / Accessibility / Best practices / SEO), mobile preset with simulated throttling:

| Page | Perf | A11y | BP | SEO |
|---|---|---|---|---|
| / | 82–87 | 100 | 100 | 100 |
| /analyze | 83–89 | 100 | 100 | 100 |
| /features | 92–96 | 100 | 100 | 100 |
| /how-it-works | 91–93 | 100 | 100 | 100 |
| /languages | 71 | 100 | 100 | 100 |
| /about | 91–97 | 100 | 100 | 100 |
| /history | 89–93 | 100 | 100 | 100 |
| /metrics | 72 | 100 | 100 | 100 |

The desktop preset scores Performance 96–100 on /, /analyze, /languages and /metrics. Measured largest-paint times are 0.15–0.6 s. The lower mobile scores are Lighthouse's simulated estimate on a slow phone, and they are driven by the JavaScript bundle size.

## Welcome page + sidebar layout

* `layout-before/` — the previous layout: analyser on the home page, top navigation.
* `layout-after/` — welcome page, safety tips, sidebar (expanded and collapsed) and mobile drawer, English and Tamil, at 375 and 1440 px (dark). Quick check only; the full width, theme and language matrix was not repeated for this change.
