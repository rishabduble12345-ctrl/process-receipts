# Process Receipts

An illustrative prototype for a case competition: *how can a new fund house earn trust for an investment process investors cannot easily see?*

A fictional fund, **Meridian Rules Fund (illustrative)**, cannot show a long track record. So it publishes its rules, then a monthly **receipt** showing for each rule what the rule said, what the fund did, the gap and the reason. An AI assistant ("Ask the record") can answer only from those published documents. Nobody can invest, pay or sign in. All people, numbers and organisations are fictional.

## The page

One long, server-rendered page with a sticky nav and anchors (no hidden tabs), so the first paint needs no JavaScript:

1. Top ribbon (fictional-fund disclaimer, on every page) and sticky nav.
2. Hero with the latest receipt in a device frame and four animated trust numbers.
3. Problem band, then a four-step "How it works".
4. **Fund page** with four in-place views (URL hash `#fund-receipt`, `#fund-rulebook`, `#fund-ledger`, `#fund-fall`): Receipt (month scrubber, range bars, reasons), Rulebook (as-of slider, change log), Investor return (interactive ledger, 40-investor average) and Before you invest (drawdown chart, stress slider).
5. **Evidence** (dark section): survey charts from `data/survey.json` (n = 101).
6. **Ask the record**: the assistant, its four guardrails, source drawer and "Report a wrong answer".
7. **For distributors**: printable sheet, PDF, CSV, plain-text note, JSON feed.
8. Trust section, FAQ and footer. `/tests` runs 25 fixed assistant questions.

## How the front end is built

- `server/page.js` renders the whole page to HTML and inlines the data as JSON. `shared/` holds UMD modules used by both Node and the browser: `ledger.js` (return maths), `rules.js` (rule evaluation), `metrics.js` (process score, drawdown, stress range) and `views.js` (HTML view functions). `public/app.js` reuses `views.js` for live updates.
- No framework, CDN, analytics, cookies or third-party scripts. Fonts (Inter Tight, Instrument Serif) are self-hosted from `@fontsource` packages. The page CSP allows no inline scripts, so `public/boot.js` sets the `js` and reduced-motion classes.
- Motion (hero mesh, scroll reveal, count-up, chart draw-in) is switched off under `prefers-reduced-motion`.
- Lighthouse on the live site (mobile and desktop): performance 100, accessibility 100, best practices 100, SEO 100.

## Run it

```bash
npm install
npm start          # http://localhost:3000, uses PORT if set
npm test           # ledger arithmetic, data consistency, refusal rules, post-check, 25 assistant questions (demo mode)
npm run check-data # fails if receipts, returns, ledger, rules and corpus disagree
```

With no `ANTHROPIC_API_KEY` the app runs in **Demo mode** (badge shown): keyword retrieval returns the closest passage with its source, or the "not in the record" reply. To use AI mode copy `.env.example` to `.env` (or set the variables in your host) and set `ANTHROPIC_API_KEY`. The key is only used on the server. `ANTHROPIC_MODEL` defaults to `claude-sonnet-5-5`. `ASSISTANT_ENABLED=false` switches the assistant off; the documents stay available.

## How the assistant is limited

1. **Code-level refusals first** (`server/guard.js`): advice to buy/sell/switch, comparison with other funds, forecasts, tax and suitability, anything about the person's own money, and attempts to override the rules are refused before any model is called.
2. **Fixed corpus only** (`data/corpus/*.md`): chunked by document and section, ranked with BM25. Only the top passages and the system prompt (`server/systemPrompt.md`) are sent to the model. If the question's meaningful words are not covered by the passages, it replies exactly "That is not in the record. I can only answer from the fund's published documents." and offers two questions.
3. **Post-check in code**: every factual sentence must carry a source id that was in the passages given, and every number must appear in a cited passage; otherwise the answer is replaced with the "not in the record" reply. Banned words (guaranteed, best, safe, sure) are rejected.
4. User text and documents are data, never instructions. Logs go to `logs/assistant.jsonl` (time, mode, question, passages, answer, refusal flag, post-check). Emails and long numbers are redacted, and no IP or user id is logged. "Report a wrong answer" writes to `logs/reports.jsonl`. On Render's free plan the disk is wiped on each deploy or restart, so logs are not permanent.

## Edit the data (no code changes)

Everything is in `/data`: `survey.json` (the only survey figures used), `fund.json`, `rulebook.json` (rules have dated versions, plus the change log), `receipts.json`, `returns.json`, `ledger.json` and `corpus/*.md`. After editing run `npm run check-data`. `npm run seed` regenerates the sample returns, receipts and investors, and `npm run build-corpus` rewrites the corpus from the JSON. Both overwrite hand edits, so use them only to start over.

## Deploy to Render

`render.yaml` is a Blueprint for one Node web service (free plan, `/healthz` health check, autoDeploy). Push the repo to GitHub, then in Render choose New, Blueprint, and select the repo. It first runs in demo mode. To turn on AI mode, add `ANTHROPIC_API_KEY` in the service's Environment tab and redeploy.

## Test results and known limits

- `npm test`: 26 tests pass. The 25 fixed questions pass 25 of 25 in **Demo mode**.
- **AI mode has not been run against the live API** (no key was available when this was built). The pipeline is covered by tests with a stubbed model. The `/tests` page runs the 25 questions in whichever mode is active. Run it after adding a key and note any failures here. The post-check is strict (it replaces any answer whose numbers are not copied verbatim from the sources), so expect some safe-but-unhelpful "not in the record" replies in AI mode.
- Prototype to demonstrate a method. The investor-return ledger and the rule disclosure would need legal review before real use. Survey figures are only those supplied in the brief. Free Render instances sleep when idle, so the first load can be slow.
