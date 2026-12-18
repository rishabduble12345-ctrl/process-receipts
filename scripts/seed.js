/* Creates the sample returns, receipts and investor ledger. Optional: the output
   files in /data are the source of truth once created and can be edited by hand.
   Run: npm run seed   (then npm run build-corpus, npm run check-data)           */
const fs = require('fs'), path = require('path');
const Rules = require('../shared/rules');
const Ledger = require('../shared/ledger');
const D = path.join(__dirname, '..', 'data');
const rulebook = JSON.parse(fs.readFileSync(path.join(D, 'rulebook.json'), 'utf8'));

// Monthly returns in percent, 18 months since launch (June 2025 to November 2026).
const R = [
  ['2025-06', 1.2, 1.0], ['2025-07', 2.0, 1.7], ['2025-08', -0.6, -0.4], ['2025-09', 1.5, 1.6], ['2025-10', 2.2, 1.9], ['2025-11', 1.0, 0.7],
  ['2025-12', 1.8, 1.5], ['2026-01', 2.4, 2.1], ['2026-02', 0.9, 1.2], ['2026-03', -9.3, -10.1], ['2026-04', 4.2, 3.9], ['2026-05', 5.1, 4.6],
  ['2026-06', 3.0, 2.7], ['2026-07', 1.1, 0.9], ['2026-08', -1.6, -1.9], ['2026-09', 2.2, 1.8], ['2026-10', 0.8, 0.6], ['2026-11', 1.9, 1.7],
];
const returns = R.map(([month, fund, bench]) => ({ month, fund, bench }));

// Month facts: breadth = % of tracked stocks above 200-day average.
const F = {
  '2025-12': [58, 89.1, 5.2, 6.8, 118], '2026-01': [63, 90.3, 4.6, 7.0, 122], '2026-02': [66, 94.0, 3.9, 7.2, 126],
  '2026-03': [31, 86.5, 8.0, 7.1, 168], '2026-04': [37, 85.4, 9.2, 6.9, 174], '2026-05': [44, 87.0, 8.4, 6.8, 150],
  '2026-06': [55, 88.6, 6.5, 6.9, 120], '2026-07': [61, 90.1, 5.4, 8.6, 102], '2026-08': [57, 89.2, 5.8, 7.6, 88],
  '2026-09': [59, 90.4, 5.1, 7.0, 76], '2026-10': [62, 91.0, 4.8, 7.2, 84], '2026-11': [64, 90.2, 5.0, 7.5, 96],
};
const REASONS = {
  '2026-03': { R2: 'The rule asked for about 10% cash. The fund held 8.0%. A large block of shares could not be sold without moving the price, so the fund sold it in smaller parts over the next three weeks.' },
  '2026-07': { R3: 'One holding rose sharply in the last week of the month and ended at 8.6% of the fund. Selling at once would have meant selling into a thin market, so the fund trimmed it below 8% in the first week of August.' },
  '2026-09': { R4: 'Markets were quiet and few rules called for a trade. The fund traded less than the low end of the range instead of trading just to hit the number.' },
};
const ISSUED = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo, 6)); return d.toISOString().slice(0, 10); };

const months = Object.keys(F);
const receipts = months.map((month) => {
  const [breadth, equity, cash, maxStock, turnover] = F[month];
  const facts = { breadth, equity, cash, maxStock, turnover };
  const rules = Rules.evaluate(facts, rulebook, month, returns).map((r) => {
    const reason = (REASONS[month] || {})[r.id] || null;
    return { ...r, status: r.status === 'off' && reason ? 'explained' : r.status, reason };
  });
  const rt = returns.find((x) => x.month === month);
  return { month, issued: ISSUED(month), facts, fundReturnPct: rt.fund, benchmarkReturnPct: rt.bench, rules };
});

// 40 fictional investors, 12 months (Dec 2025 to Nov 2026). flows[t] = money added (+) or taken out (-) at the start of month t.
let seed = 7;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (lo, hi, step) => lo + Math.floor(rnd() * ((hi - lo) / step + 1)) * step;
const last12 = returns.slice(-12).map((r) => r.fund);
const investors = [];
const add = (kind, flows) => investors.push({ id: 'I' + String(investors.length + 1).padStart(2, '0'), kind, flows });
for (let i = 0; i < 14; i++) { const f = Array(12).fill(0); f[0] = pick(20000, 200000, 5000); add('Lump sum, then held', f); }
for (let i = 0; i < 10; i++) { const a = pick(5000, 15000, 2500); add('Monthly savings', Array(12).fill(a)); }
for (let i = 0; i < 10; i++) {
  const f = Array(12).fill(0); f[0] = pick(30000, 100000, 5000); f[2] = pick(50000, 150000, 10000);
  const w = Ledger.walk(last12, f); // value at start of month 4 (April) before that month's return
  const valueBefore = w.values[3]; f[4] = -Math.round(valueBefore * 0.7 / 1000) * 1000; add('Added after gains, sold after the fall', f);
}
for (let i = 0; i < 6; i++) { const f = Array(12).fill(0); f[0] = pick(30000, 80000, 5000); f[8] = pick(40000, 100000, 10000); add('Topped up after the recovery', f); }
const per = investors.map((inv) => { const c = Ledger.compare(last12, inv.flows); return { ...inv, investorReturnPct: Math.round(c.investorPct * 100) / 100 }; });
const fundPct = Ledger.timeWeighted(last12) * 100;
const avg = per.reduce((a, b) => a + b.investorReturnPct, 0) / per.length;
const ledger = {
  note: 'Fictional investors. flows[t] is money added (+) or taken out (-) at the start of each of the 12 months, December 2025 to November 2026. Returns are the fund returns in returns.json.',
  window: { from: '2025-12', to: '2026-11' },
  workedExample: { returnsPct: [20, -10], flows: [100, 100], periodLabel: 'Year' },
  defaults: { lumpSum: 100000, extraAmount: 100000, extraAtPeriod: 7 },
  investors: per,
  aggregate: { n: per.length, fundReturnPct: Math.round(fundPct * 100) / 100, averageInvestorReturnPct: Math.round(avg * 100) / 100 },
};
ledger.aggregate.gapPoints = Math.round((ledger.aggregate.fundReturnPct - ledger.aggregate.averageInvestorReturnPct) * 100) / 100;

fs.writeFileSync(path.join(D, 'returns.json'), JSON.stringify({ note: 'Monthly returns in percent. Fictional. Past figures only.', months: returns }, null, 2));
fs.writeFileSync(path.join(D, 'receipts.json'), JSON.stringify({ receipts }, null, 2));
fs.writeFileSync(path.join(D, 'ledger.json'), JSON.stringify(ledger, null, 1));
console.log('fund 12m', fundPct.toFixed(2), 'avg investor', avg.toFixed(2), 'gap', ledger.aggregate.gapPoints);
receipts.forEach((r) => console.log(r.month, r.rules.map((x) => x.status[0]).join(' ')));
