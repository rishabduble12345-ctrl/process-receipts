# Process Receipts

An illustrative fund platform prototype. Each fictional fund can publish its rules as ranges, then a monthly **process receipt**: for each rule, what it said, what the fund did, the gap and the reason. A **Process Score** measures how open a fund is and whether it follows its own rules. It is not a performance rating, and a fund can follow every rule and still lose money. Nobody can invest, pay or sign in. All funds, people and numbers are fictional (ten funds, "illustrative").

## Routes

| Route | What it is |
|---|---|
| `/` | Home: hero receipt, two orderings of the same ten funds, how it works, FAQ |
| `/funds` | Fund list with filters and sort (1-year return, 3-year, fee, size, stars, Process Score) |
| `/funds/:id` | Fund page. Tabs: Overview, Process receipt, Rulebook, Investor return, Fall note, Documents, Ask the record |
| `/compare?ids=a,b,c` | Up to three funds side by side |
| `/distributor` | Facts-only sheet, PDF, CSV and JSON feed from the same receipt |
| `/console` | Team console (demo): build a receipt from the rule engine, write reasons, two sign-offs, publish |
| `/lab` | Choice Lab: three anonymous screens, results shown in the console |
| `/about` | Method, Process Score breakdown, glossary, rollout |
| `/tests` | 30 fixed assistant questions |
| `/healthz` | Health check |

API: `/api/funds`, `/api/funds/:id`, `/api/funds/:id/receipt/:month`, `/api/funds/:id/ledger`, `/api/feed/:id/:month.csv|.json`, `POST /api/ask`, `POST /api/lab/result`.

The Ask-the-record assistant is docked on every page and knows which fund is open.

## How it works

- Rule engine (`shared/rules.js`) is data-driven with dated rule versions. Receipts, console checks, feeds and the assistant's tools all read the same engine output.
- `shared/ledger.js` computes fund (time-weighted) and investor (money-weighted) return. The worked example (+20% then -10%, 100 in at the start and 100 at year 2) gives +8.0% and about -1.3%.
- `shared/views.js` renders HTML on the server for the first paint and in the browser for live updates.
- Assistant (`server/assistant.js`): guard rules, retrieval over published documents, optional model with tool calls (`server/tools.js`), post-check of sources, numbers and banned words, logs, and a kill switch. It runs in demo mode (extractive answers) with no API key.
- No framework, CDN, analytics or cookies. Fonts are self-hosted. The CSP allows no inline scripts.

## Run it

```bash
npm install
npm run seed         # regenerate data/ (deterministic)
npm run build-corpus # regenerate data/corpus/
npm run check-data
npm test
npm start            # http://localhost:3000
```

Environment: `ANTHROPIC_API_KEY` (server side only, optional), `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), `ASSISTANT_ENABLED`.

## Limits

Console, lab and log state is held in memory and `runtime/` and resets on each deploy. Free hosting sleeps when idle, so the first load can be slow.
