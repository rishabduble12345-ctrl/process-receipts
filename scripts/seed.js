/* Builds every fictional dataset, deterministically (fixed seeds): funds, NAV, holdings, rulebooks,
   receipts (computed by the rule engine from monthly facts plus manager-written reasons) and ledgers.
   Run: npm run seed, then npm run build-corpus, then npm run check-data.                              */
const fs = require('fs'), path = require('path');
const Rules = require('../shared/rules'), Ledger = require('../shared/ledger'), M = require('../shared/metrics');
const D = path.join(__dirname, '..', 'data');
const put = (rel, obj) => { fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true }); fs.writeFileSync(path.join(D, rel), typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1)); };

// ---- deterministic random numbers ----
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const normal = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const r2 = (x) => Math.round(x * 100) / 100;

// ---- months ----
const END = '2026-11';
const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
function monthsBetween(from, to) { const out = []; let [y, m] = from.split('-').map(Number); const [ty, tm] = to.split('-').map(Number); while (y < ty || (y === ty && m <= tm)) { out.push(ym(y, m)); m++; if (m > 12) { m = 1; y++; } } return out; }
const LAST12 = monthsBetween('2025-12', END);

// ---- the shared market (a broad equity index). Last 18 months are fixed; older months are seeded. ----
const FUND1 = [['2025-06', 1.2, 1.0], ['2025-07', 2.0, 1.7], ['2025-08', -0.6, -0.4], ['2025-09', 1.5, 1.6], ['2025-10', 2.2, 1.9], ['2025-11', 1.0, 0.7], ['2025-12', 1.8, 1.5], ['2026-01', 2.4, 2.1], ['2026-02', 0.9, 1.2], ['2026-03', -9.3, -10.1], ['2026-04', 4.2, 3.9], ['2026-05', 5.1, 4.6], ['2026-06', 3.0, 2.7], ['2026-07', 1.1, 0.9], ['2026-08', -1.6, -1.9], ['2026-09', 2.2, 1.8], ['2026-10', 0.8, 0.6], ['2026-11', 1.9, 1.7]];
const market = {};
{ const r = rng(2024); for (const m of monthsBetween('2008-12', '2025-05')) market[m] = Math.max(-11, Math.min(11, 1.0 + 3.6 * normal(r)));
  Object.assign(market, { '2020-02': -5, '2020-03': -14, '2020-04': -3.5, '2020-05': 4, '2020-06': 6 });
  for (const [m, , b] of FUND1) market[m] = b; }

// Shift a block of monthly returns by a constant so that its cumulative return hits a target.
function fit(arr, from, to, targetPct) {
  const prod = (c) => { let p = 1; for (let i = from; i < to; i++) p *= 1 + (arr[i] + c) / 100; return p; };
  const want = 1 + targetPct / 100; let lo = -15, hi = 15;
  for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (prod(mid) < want) lo = mid; else hi = mid; }
  const c = (lo + hi) / 2; for (let i = from; i < to; i++) arr[i] = r2(arr[i] + c);
}
// Fit 1y, 3y, 5y windows counted back from the last month (inner windows first, so outer ones stay exact).
function fitTargets(arr, t1, t3, t5) {
  const n = arr.length, cagrToCum = (c, y) => (Math.pow(1 + c / 100, y) - 1) * 100;
  const cumOf = (a, b) => { let p = 1; for (let i = a; i < b; i++) p *= 1 + arr[i] / 100; return (p - 1) * 100; };
  if (t5 !== undefined && n >= 60) { fit(arr, n - 60, n - 36, ((1 + cagrToCum(t5, 5) / 100) / ((1 + cagrToCum(t3, 3) / 100))) * 100 - 100); }
  if (t3 !== undefined && n >= 36) { const c12 = 1 + (t1 === undefined ? cumOf(n - 12, n) : t1) / 100; fit(arr, n - 36, n - 12, ((1 + cagrToCum(t3, 3) / 100) / c12) * 100 - 100); }
  if (t1 !== undefined) fit(arr, n - 12, n, t1);
}
// Re-fit so that the final windows are exact after outer blocks were set (inner first).
function series(spec, benchBase) {
  const months = monthsBetween(spec.launched.slice(0, 7), END), r = rng(spec.seed), n = months.length;
  const fund = months.map((m) => spec.liquid ? 0.55 + 0.03 * normal(r) : spec.beta * market[m] + 0.3 + (spec.sigma || 0.9) * normal(r));
  const bench = months.map((m) => spec.liquid ? 0.54 + 0.01 * normal(r) : (spec.bbeta || spec.beta) * market[m] + 0.25 + 0.15 * normal(r));
  const a = spec.alpha || [0, 0, 0];
  fitTargets(fund, spec.f1, spec.f3, spec.f5);
  fitTargets(bench, spec.f1 === undefined ? undefined : spec.f1 - a[0], spec.f3 === undefined ? undefined : spec.f3 - a[1], spec.f5 === undefined ? undefined : spec.f5 - a[2]);
  const cat = bench.map((b) => r2(b - (spec.liquid ? 0.02 : 0.05)));
  if (spec.cat1y !== undefined) { const c = cat.slice(); fit(c, n - 12, n, spec.cat1y); c.forEach((v, i) => { cat[i] = v; }); }
  return months.map((m, i) => ({ month: m, fund: r2(fund[i]), bench: r2(bench[i]), cat: cat[i] }));
}

const FUNDS = [
  { id: 'meridian-rules', name: 'Meridian Rules Fund', house: 'Meridian', houseAge: 'New fund house, founded 2025', category: 'Flexi cap', launched: '2025-06-02', benchmark: 'Meridian Broad Market Index (fictional)', size: 612, expense: 1.05, exitLoad: '1% if units are sold within 12 months of buying; none after that', minInv: 'Rs 5,000', risk: 'Very high', managers: ['Anika Rao', 'Dev Malhotra'], turnover: 106, process: 'full', own: 12, fixed: true, equity: [65, 95] },
  { id: 'meridian-steady', name: 'Meridian Steady Allocator', house: 'Meridian', houseAge: 'New fund house, founded 2025', category: 'Multi asset', launched: '2025-10-01', benchmark: 'Meridian Blended Index (fictional)', size: 340, expense: 0.95, exitLoad: '1% if units are sold within 6 months; none after that', minInv: 'Rs 5,000', risk: 'High', managers: ['Dev Malhotra', 'Isha Menon'], turnover: 108, process: 'partial', own: 9, seed: 21, beta: 0.55, bbeta: 0.6, sigma: 0.4, f1: 4.1, alpha: [-2.7, 0, 0], equity: [35, 65] },
  { id: 'northwind-flexi', name: 'Northwind Flexi Cap', house: 'Northwind', houseAge: 'Established fund house, founded 2004', category: 'Flexi cap', launched: '2012-11-01', benchmark: 'Northwind Broad 500 Index (fictional)', size: 9400, expense: 0.72, exitLoad: '1% if sold within 12 months', minInv: 'Rs 500', risk: 'Very high', managers: ['Rohit Bansal'], turnover: 54, process: 'none', stars: 4, seed: 31, beta: 0.98, f1: 15.3, f3: 17.1, f5: 15.0, alpha: [1.8, 1.5, 1.2] },
  { id: 'northwind-large', name: 'Northwind Large Cap', house: 'Northwind', houseAge: 'Established fund house, founded 2004', category: 'Large cap', launched: '2008-12-01', benchmark: 'Northwind Large 100 Index (fictional)', size: 18500, expense: 0.58, exitLoad: '1% if sold within 12 months', minInv: 'Rs 500', risk: 'Very high', managers: ['Meena Kulkarni', 'Rohit Bansal'], turnover: 38, process: 'none', stars: 5, seed: 41, beta: 0.9, f1: 13.6, f3: 14.9, f5: 13.8, alpha: [0.9, 1.1, 1.0] },
  { id: 'northwind-mid', name: 'Northwind Mid Cap', house: 'Northwind', houseAge: 'Established fund house, founded 2004', category: 'Mid cap', launched: '2015-11-02', benchmark: 'Northwind Mid 150 Index (fictional)', size: 6200, expense: 0.81, exitLoad: '1% if sold within 12 months', minInv: 'Rs 500', risk: 'Very high', managers: ['Sanjay Verma'], turnover: 310, process: 'none', stars: 3, seed: 51, beta: 1.25, f1: 19.8, f3: 22.4, f5: 18.1, alpha: [3.2, 2.9, 2.1] },
  { id: 'cedar-growth', name: 'Cedar Growth Opportunities', house: 'Cedar', houseAge: 'Mid-age fund house, founded 2014', category: 'Flexi cap', launched: '2019-11-01', benchmark: 'Cedar Broad Index (fictional)', size: 2700, expense: 0.94, exitLoad: '1% if sold within 12 months', minInv: 'Rs 1,000', risk: 'Very high', managers: ['Tara Nair'], turnover: 82, process: 'partial-note', stars: 3, seed: 61, beta: 1.02, f1: 10.9, f3: 13.3, f5: 12.6, alpha: [-0.4, 0.2, 0.1], equity: [65, 100] },
  { id: 'cedar-value', name: 'Cedar Value Fund', house: 'Cedar', houseAge: 'Mid-age fund house, founded 2014', category: 'Value', launched: '2017-11-01', benchmark: 'Cedar Value Index (fictional)', size: 3300, expense: 0.88, exitLoad: '1% if sold within 12 months', minInv: 'Rs 1,000', risk: 'Very high', managers: ['Tara Nair', 'Kabir Shah'], turnover: 47, process: 'none', stars: 3, seed: 71, beta: 0.92, f1: 8.2, f3: 12.1, f5: 14.2, alpha: [-1.9, -0.8, 0.6] },
  { id: 'cedar-balanced', name: 'Cedar Balanced Advantage', house: 'Cedar', houseAge: 'Mid-age fund house, founded 2014', category: 'Dynamic asset allocation', launched: '2020-11-02', benchmark: 'Cedar Hybrid Index (fictional)', size: 1450, expense: 0.97, exitLoad: '1% if sold within 12 months', minInv: 'Rs 1,000', risk: 'High', managers: ['Kabir Shah'], turnover: 72, process: 'partial', stars: 4, seed: 81, beta: 0.58, bbeta: 0.6, sigma: 0.4, f1: 9.6, f3: 11.2, f5: 11.0, alpha: [0.4, 0.5, 0.6], equity: [30, 70] },
  { id: 'meridian-liquid', name: 'Meridian Liquid Fund', house: 'Meridian', houseAge: 'New fund house, founded 2025', category: 'Liquid', launched: '2025-08-01', benchmark: 'Meridian Overnight Index (fictional)', size: 1280, expense: 0.18, exitLoad: 'None after 7 days', minInv: 'Rs 5,000', risk: 'Low to moderate', managers: ['Isha Menon'], turnover: 0, process: 'full', own: 6, seed: 91, liquid: true, f1: 6.8, alpha: [0.15, 0, 0] },
  { id: 'northwind-index50', name: 'Northwind Index 50', house: 'Northwind', houseAge: 'Established fund house, founded 2004', category: 'Index', launched: '2014-11-03', benchmark: 'Northwind Large 100 Index (fictional)', size: 7800, expense: 0.12, exitLoad: 'None', minInv: 'Rs 500', risk: 'Very high', managers: ['Meena Kulkarni'], turnover: 9, process: 'none', stars: 4, seed: 101, beta: 1.0, sigma: 0.12, f1: 12.9, f3: 15.4, f5: 14.6, alpha: [-0.2, -0.2, -0.2] },
];

// ---- rulebooks ----
const PUB = '2026-12-01';
const V = (from, sentence, range, params) => ({ from, sentence, range, params });
const equityRules = (o) => [
  { id: 'R1', title: 'Equity exposure', kind: 'band', fact: 'equity', scale: [0, 100], said: 'Equity between {min}% and {max}%.', did: 'Equity was {v}%.', why: 'The fund is meant to own shares most of the time, but never all-in. A floor and a ceiling keep it from drifting into something investors did not sign up for.', versions: [V(o.from, `Equity exposure stays between ${o.eq[0]}% and ${o.eq[1]}%.`, `${o.eq[0]}% to ${o.eq[1]}% of the fund`, { min: o.eq[0], max: o.eq[1], nearMargin: o.eqNear || 2 })] },
  { id: 'R2', title: 'Cash in weak markets', kind: 'cashFloor', scale: [0, o.cashScale || 12], why: 'When most stocks are trending down, holding more cash cushions a fall and gives the fund money to use later. The 200-day average is a plain, public test, so nobody has to take our word for what a weak market is.', versions: [V(o.from, `Cash rises toward ${o.tiers[0].target}% when fewer than 40% of tracked stocks are above their 200-day average. It is about ${o.tiers[1].target}% between 40% and 60%, and about ${o.tiers[2].target}% above 60%.`, `Cash rises toward ${o.tiers[0].target}% if fewer than 40% of tracked stocks are above their 200-day average`, { tiers: o.tiers, onGap: 0.5, nearGap: o.nearGap || 1.5 })] },
  { id: 'R3', title: 'Single-stock cap', kind: 'cap', fact: 'maxStock', scale: [0, 12], said: 'No single stock above {max}% of the fund.', did: 'The largest stock was {v}%.', why: "One company's bad news should not be able to hurt the whole fund. A cap on any single stock limits that harm.", versions: o.capVersions || [V(o.from, `No single stock above ${o.cap}% of the fund.`, `${o.cap}% of the fund at most`, { max: o.cap, nearMargin: 0.5 })] },
  { id: 'R4', title: 'Yearly turnover', kind: 'band', fact: 'turnover', scale: [0, 250], decimals: 0, said: 'Yearly turnover between {min}% and {max}%.', did: 'Yearly turnover pace was {v}%.', why: 'Turnover is how much of the fund is bought and sold in a year. Too low and the fund is not acting on its own rules. Too high and trading costs eat into returns. Here it is measured as the last three months of trading, scaled to a year.', versions: o.turnVersions || [V(o.from, `Yearly turnover stays between ${o.turn[0]}% and ${o.turn[1]}%.`, `${o.turn[0]}% to ${o.turn[1]}% a year`, { min: o.turn[0], max: o.turn[1], nearMargin: o.turnNear || 10 })] },
  { id: 'R5', title: 'Public review if the fund trails', kind: 'trailing', why: 'A fund that follows its rules can still do worse than others. This rule means that if it trails its category average by a wide margin, the managers must explain their approach in public, on a date set in advance.', versions: [V(o.from, 'The fund publicly reviews its approach if it trails its category average by more than 5 points over 12 months.', 'Public review if behind by more than 5 points over 12 months', { gapPoints: 5, months: 12, nearMargin: 1.5 })] },
];
const TIERS_STD = [{ below: 40, target: 10 }, { below: 60, target: 5 }, { target: 2 }];
const BOOKS = {
  'meridian-rules': { published: PUB, publishDelayDays: 30, rules: equityRules({ from: '2025-06-02', eq: [65, 95], tiers: TIERS_STD, capVersions: [V('2025-06-02', 'No single stock above 10% of the fund.', '10% of the fund at most', { max: 10, nearMargin: 0.5 }), V('2026-01-05', 'No single stock above 8% of the fund.', '8% of the fund at most', { max: 8, nearMargin: 0.5 })], turnVersions: [V('2025-06-02', 'Yearly turnover stays between 70% and 200%.', '70% to 200% a year', { min: 70, max: 200, nearMargin: 10 }), V('2026-05-04', 'Yearly turnover stays between 80% and 200%.', '80% to 200% a year', { min: 80, max: 200, nearMargin: 10 })] }),
    changeLog: [{ id: 'C1', rule: 'R3', effective: '2026-01-05', published: '2026-02-04', old: 'No single stock above 10% of the fund', new: 'No single stock above 8% of the fund', reason: 'A tighter cap limits the damage if one company has bad news. The managers chose to tighten it after six months of running the fund.' }, { id: 'C2', rule: 'R4', effective: '2026-05-04', published: '2026-06-03', old: 'Yearly turnover between 70% and 200%', new: 'Yearly turnover between 80% and 200%', reason: 'A fund that trades very little may not be acting on its own rules. The floor was raised so that low activity has to be explained.' }] },
  'meridian-steady': { published: PUB, publishDelayDays: 30, rules: equityRules({ from: '2025-10-01', eq: [35, 65], eqNear: 3, tiers: [{ below: 40, target: 15 }, { below: 60, target: 8 }, { target: 4 }], nearGap: 2, cashScale: 18, cap: 6, turn: [60, 160], turnNear: 8 }), changeLog: [] },
  'cedar-balanced': { published: PUB, publishDelayDays: 30, rules: equityRules({ from: '2025-11-02', eq: [30, 70], eqNear: 3, tiers: [{ below: 40, target: 12 }, { below: 60, target: 6 }, { target: 3 }], nearGap: 2, cashScale: 18, cap: 7, turn: [40, 120], turnNear: 8 }), changeLog: [] },
  'cedar-growth': { published: '2026-01-15', publishDelayDays: 30, annualNote: true, rules: [equityRules({ from: '2025-01-15', eq: [65, 100], tiers: TIERS_STD, cap: 9, turn: [40, 140] })[0], equityRules({ from: '2025-01-15', eq: [65, 100], tiers: TIERS_STD, cap: 9, turn: [40, 140] })[2], equityRules({ from: '2025-01-15', eq: [65, 100], tiers: TIERS_STD, cap: 9, turn: [40, 140] })[4]], changeLog: [] },
  'meridian-liquid': { published: PUB, publishDelayDays: 30, rules: [
    { id: 'R1', title: 'Average maturity', kind: 'band', fact: 'maturity', unit: ' days', decimals: 0, scale: [0, 90], said: 'Average maturity between {min} and {max} days.', did: 'Average maturity was {v} days.', why: 'A liquid fund should hold short-dated paper. A short average maturity keeps the value steady and the money easy to get back.', versions: [V('2025-08-01', 'Average maturity stays between 20 and 60 days.', '20 to 60 days', { min: 20, max: 60, nearMargin: 5 })] },
    { id: 'R2', title: 'Single-issuer cap', kind: 'cap', fact: 'topIssuer', scale: [0, 15], said: 'No single issuer above {max}% of the fund.', did: 'The largest issuer was {v}%.', why: "One borrower's trouble should not be able to hurt the whole fund.", versions: [V('2025-08-01', 'No single issuer above 10% of the fund.', '10% of the fund at most', { max: 10, nearMargin: 0.5 })] },
    { id: 'R3', title: 'Cash-like holdings', kind: 'min', fact: 'overnight', scale: [0, 40], said: 'Overnight and treasury-bill holdings of at least {min}%.', did: 'Overnight and treasury-bill holdings were {v}%.', why: 'A cushion of cash-like holdings lets the fund meet withdrawals without selling other paper in a hurry.', versions: [V('2025-08-01', 'Overnight and treasury-bill holdings stay at or above 15% of the fund.', '15% of the fund or more', { min: 15, nearMargin: 3 })] },
    { id: 'R4', title: 'Credit quality', kind: 'min', fact: 'topGrade', scale: [80, 100], said: 'At least {min}% of holdings rated in the top grade.', did: '{v}% of holdings were rated in the top grade.', why: 'The fund only wants paper that very likely pays back on time.', versions: [V('2025-08-01', 'At least 95% of holdings are rated in the top grade.', '95% of holdings or more', { min: 95, nearMargin: 1.5 })] },
    { id: 'R5', title: 'Public review if the fund trails', kind: 'trailing', why: 'If the fund trails its category average by more than 1.5 points over 12 months, the managers explain their approach in public.', versions: [V('2025-08-01', 'The fund publicly reviews its approach if it trails its category average by more than 1.5 points over 12 months.', 'Public review if behind by more than 1.5 points over 12 months', { gapPoints: 1.5, months: 12, nearMargin: 0.5 })] },
  ], changeLog: [] },
};

// ---- monthly facts (what the fund held). breadth is shared by every equity fund. ----
const BREADTH = [58, 63, 66, 31, 37, 44, 55, 61, 57, 59, 62, 64];
const mk = (rows, keys) => Object.fromEntries(LAST12.map((m, i) => [m, Object.fromEntries(keys.map((k, j) => [k, rows[i][j]]))]));
const EQ = ['breadth', 'equity', 'cash', 'maxStock', 'turnover'];
const FACTS = {
  'meridian-rules': mk([[58, 89.1, 5.2, 6.8, 118], [63, 90.3, 4.6, 7.0, 122], [66, 94.0, 3.9, 7.2, 126], [31, 86.5, 8.0, 7.1, 168], [37, 85.4, 9.2, 6.9, 174], [44, 87.0, 8.4, 6.8, 150], [55, 88.6, 6.5, 6.9, 120], [61, 90.1, 5.4, 8.3, 102], [57, 89.2, 5.8, 7.4, 92], [59, 90.4, 5.1, 7.0, 203], [62, 91.0, 4.8, 7.2, 98], [64, 90.2, 5.0, 7.3, 106]], EQ),
  'meridian-steady': mk([[58, 52.0, 8.2, 4.9, 96], [63, 54.0, 4.6, 5.0, 101], [66, 55.0, 4.4, 5.1, 104], [31, 47.0, 12.4, 5.2, 130], [37, 45.0, 14.4, 5.0, 138], [44, 48.0, 8.6, 4.8, 120], [55, 50.0, 8.1, 4.9, 110], [61, 52.0, 4.3, 5.6, 98], [57, 51.0, 8.3, 5.0, 92], [59, 53.0, 8.0, 4.9, 97], [62, 54.0, 4.2, 5.1, 103], [64, 55.0, 4.1, 5.0, 108]], EQ),
  'meridian-liquid': mk([[41, 7.2, 24, 99.2], [44, 7.0, 22, 99.0], [38, 6.8, 25, 99.1], [35, 10.4, 31, 97.6], [46, 8.0, 27, 96.2], [52, 7.1, 23, 98.8], [49, 6.9, 22, 99.0], [45, 7.4, 24, 99.1], [43, 7.0, 26, 99.2], [40, 6.8, 25, 98.9], [42, 7.2, 23, 99.0], [44, 7.0, 24, 99.1]], ['maturity', 'topIssuer', 'overnight', 'topGrade']),
};
// Cedar Balanced publishes only the last four months.
FACTS['cedar-balanced'] = Object.fromEntries(['2026-08', '2026-09', '2026-10', '2026-11'].map((m, i) => [m, Object.fromEntries(EQ.map((k, j) => [k, [[57, 48.0, 6.0, 5.9, 70], [59, 50.0, 5.4, 6.0, 66], [62, 49.0, 3.6, 5.8, 72], [64, 50.0, 3.7, 6.3, 75]][i][j]]))]));
const PUBLISHED = { 'meridian-rules': 12, 'meridian-steady': 8, 'meridian-liquid': 12, 'cedar-balanced': 2 }; // first N months of the facts (rules-fund: all)
const REASONS = {
  'meridian-rules': {
    '2026-03': { R2: 'The rule asked for about 10% cash. The fund held 8.0%. A large block of shares could not be sold without moving the price, so the fund sold it in smaller parts over the next three weeks.' },
    '2026-07': { R3: 'One holding rose sharply in the last week of the month and was 8.3% of the fund for four days. The fund trimmed it back below 8% within the week.' },
    '2026-09': { R4: 'Markets turned sharply in the first half of the month and the fund made more trades than usual to follow its own rules. Its trading pace touched 203%, just above the top of the range. It was back inside the range the next month.' },
  },
  'meridian-steady': { '2026-03': { R2: 'The rule asked for about 15% cash. The fund held 12.4%. Some bond holdings could not be sold at a fair price during the fall, so the fund raised cash in stages over the following month.' } },
  'meridian-liquid': { '2026-03': { R2: 'A large issuer rolled its paper over later than planned, which lifted its share to 10.4% for nine days. The fund reduced it below 10% by mid-April.' } },
};
const ISSUED = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 6)).toISOString().slice(0, 10); };

// ---- holdings (fictional companies) ----
const NAMES = ['Aldermoor Steel', 'Brightwater Power', 'Calloway Foods', 'Dunmere Pharma', 'Eastlake Bank', 'Fernhill Cement', 'Granite Peak Motors', 'Harrowgate Telecom', 'Ivywood Retail', 'Juniper Software', 'Kestrel Logistics', 'Lindenfield Insurance', 'Marlowe Energy', 'Northfold Chemicals', 'Oakridge Housing', 'Pinecrest Hospitals', 'Quillon Textiles', 'Ravenscar Mining', 'Silverbrook Finance', 'Thornbury Consumer', 'Underhill Paints', 'Valemont Utilities', 'Westmarch Airlines', 'Yarrow Electronics', 'Zephyr Renewables', 'Ashgrove Fertilisers', 'Bramblewick Hotels', 'Cobalt Harbour Shipping', 'Driftwood Media', 'Elmstead Foods'];
const SECTORS = ['Banking and finance', 'Technology', 'Energy and power', 'Consumer', 'Healthcare', 'Industrials', 'Materials', 'Telecom and media'];
function holdings(spec, top) {
  if (spec.liquid) return { top10: [['Treasury bill, 91 day (fictional issue)', 'Treasury bills', 10.4], ['Harbour Finance paper', 'Commercial paper', 7.0], ['Eastlake Bank deposit', 'Certificates of deposit', 6.4], ['Overnight repo', 'Repo', 6.1], ['Treasury bill, 182 day (fictional issue)', 'Treasury bills', 5.8], ['Calloway Foods paper', 'Commercial paper', 5.2], ['Silverbrook Finance deposit', 'Certificates of deposit', 4.9], ['Lindenfield Insurance paper', 'Commercial paper', 4.6], ['Overnight repo, second counterparty', 'Repo', 4.3], ['Northfold Chemicals paper', 'Commercial paper', 3.9]].map(([name, sector, weight]) => ({ name, sector, weight })).map((h, i) => i === 0 ? { ...h, weight: top } : h), sectors: [['Treasury bills', 34.0], ['Commercial paper', 29.5], ['Certificates of deposit', 21.5], ['Repo', 15.0]].map(([sector, weight]) => ({ sector, weight })) };
  const r = rng(spec.seed + 5), idx = [...NAMES.keys()].sort(() => r() - 0.5).slice(0, 10);
  const n = spec.category === 'Index' ? 50 : spec.category === 'Large cap' ? 40 : 35;
  const w = []; let rem = top; for (let i = 0; i < 10; i++) { w.push(i === 0 ? top : r2(Math.max(1.1, w[i - 1] * (0.8 + 0.1 * r())))); }
  const sec = SECTORS.map((s, i) => ({ sector: s, weight: 8 + (SECTORS.length - i) * 2.2 + 4 * r() })); const tot = sec.reduce((a, b) => a + b.weight, 0);
  sec.forEach((s) => { s.weight = r2(s.weight / tot * 100); }); sec[0].weight = r2(sec[0].weight + 100 - sec.reduce((a, b) => a + b.weight, 0));
  return { top10: idx.map((k, i) => ({ name: NAMES[k] + ' Ltd', sector: SECTORS[(k + i) % SECTORS.length], weight: w[i] })), sectors: sec, stockCount: n };
}

// ---- build everything ----
const monthName = (m) => Rules.monthLabel(m);
const summary = [];
for (const spec of FUNDS) {
  // returns
  let rets;
  if (spec.fixed) rets = FUND1.map(([month, fund, bench]) => ({ month, fund, bench, cat: r2(bench - 0.05) }));
  else { if (spec.id === 'meridian-steady') spec.cat1y = undefined; rets = series(spec); if (spec.id === 'meridian-steady') { /* category average 2.1 points ahead of the fund over 12 months */ const n = rets.length, f12 = M.cum(rets.map((r) => r.fund), 12), cat = rets.map((r) => r.cat); fit(cat, n - 12, n, f12 + 2.1 * 1.0); cat.forEach((c, i) => { rets[i].cat = c; }); } }
  // NAV
  let nav = 10, bn = 10;
  const navRows = rets.map((r) => { nav *= 1 + r.fund / 100; bn *= 1 + r.bench / 100; return [r.month, r.fund, r.bench, r.cat, nav.toFixed(4), bn.toFixed(4)].join(','); });
  put(`nav/${spec.id}.csv`, 'month,fund_pct,bench_pct,cat_pct,nav,bench_nav\n' + navRows.join('\n') + '\n');
  const s = M.unitSeries(rets.map((r) => r.fund)), lf = M.largestFall(s), mons = rets.map((r) => r.month);
  const lblAt = (i) => (i <= 0 ? null : mons[i - 1]);
  const age = rets.length;
  // facts, rulebook, receipts
  const book = BOOKS[spec.id] || null, facts = FACTS[spec.id] || null;
  const f = {
    id: spec.id, name: spec.name, house: spec.house, houseAge: spec.houseAge, category: spec.category, launched: spec.launched, monthsSinceLaunch: age, benchmark: spec.benchmark,
    sizeCrore: spec.size, sizeAsOf: '2026-11-30', stars: spec.stars && age >= 36 ? spec.stars : null, risk: spec.risk, turnoverPct: facts && spec.id !== 'meridian-liquid' ? Object.values(facts).slice(-1)[0].turnover : spec.turnover,
    fees: { yearlyFeePct: spec.expense, entryFee: 'None', exitFee: spec.exitLoad }, minInvestment: spec.minInv, processLevel: spec.process,
    people: { leadManager: spec.managers[0], coManager: spec.managers[1] || null, managers: spec.managers, complianceHead: spec.process === 'none' ? null : spec.house === 'Meridian' ? 'Farida Khan' : 'Arjun Pillai', operations: 'Operations team', assistantContact: spec.house === 'Meridian' ? 'Meera Iyer, Investor Information Officer' : spec.house === 'Cedar' ? 'Naina Joshi, Investor Services' : 'Vikram Rao, Investor Services' },
    largestFall: { depthPct: r2(-lf.depth), peakMonthEnd: lblAt(lf.peak), lowMonthEnd: lblAt(lf.low), recoveredMonthEnd: lf.recovery > 0 ? lblAt(lf.recovery) : null, peakIndex: lf.peak, lowIndex: lf.low },
    whoShouldNotUse: spec.liquid ? ['Anyone who wants growth over many years. A liquid fund is for money you may need soon.', 'Anyone who wants a fixed or promised return. This fund promises only to follow its published rules.', 'Anyone who will not read a short monthly receipt.'] : ['Anyone who needs the money within three years.', `Anyone who could not sit through a fall of ${r2(-lf.depth)}% or more. It has happened before, and a larger fall is possible.`, 'Anyone who wants a fixed or promised return. Past returns are not a promise.'].concat(spec.process === 'full' || spec.process === 'partial' ? ['Anyone who will not read a short monthly receipt.'] : []),
  };
  if (spec.own) f.managersOwnMoney = { shareOfLiquidWealthPct: spec.own, note: `${spec.managers.length > 1 ? 'Each of the two managers holds' : 'The manager holds'} about ${spec.own}% of ${spec.managers.length > 1 ? 'their' : 'their'} own liquid wealth in this fund, on top of anything the rules require.` };
  if (spec.id === 'meridian-rules') f.independentChecker = { name: 'Northgate Assurance LLP (fictional)', date: '2026-10-15', latestFinding: "All twelve monthly receipts matched the fund's trade and holding records. One timing note: the July trim of the largest stock was completed in the first week of August, as the July receipt says." };
  if (spec.id === 'meridian-liquid') f.independentChecker = { name: 'Northgate Assurance LLP (fictional)', date: '2026-08-20', latestFinding: "The monthly receipts matched the fund's holding records. One timing note: the March issuer share was reduced on the date the receipt gives." };
  if (book && !book.annualNote) {
    const eq = book.rules.find((r) => r.id === 'R1'), r2r = book.rules.find((r) => r.id === 'R2');
    if (spec.liquid) f.stress = null;
    else { const v = eq.versions[eq.versions.length - 1].params; f.stress = { equityLow: v.min, equityHigh: v.max, beta: spec.id === 'meridian-rules' ? 1.05 : spec.id === 'meridian-steady' ? 0.95 : 1.0, r2TriggerFallPct: 8, cashTarget: r2r.versions[0].params.tiers[0].target, basis: spec.id === 'meridian-rules' ? 'March 2026: the benchmark fell 10.1% and only 31% of tracked stocks stayed above their 200-day average.' : 'In weak markets the rule raises cash toward its target.' }; }
  }
  put(`funds/${spec.id}.json`, f);
  const top = facts ? (spec.liquid ? Object.values(facts).slice(-1)[0].topIssuer : Object.values(facts).slice(-1)[0].maxStock) : r2(spec.category === 'Index' ? 9.1 : spec.category === 'Large cap' ? 8.6 : 6.4);
  put(`holdings/${spec.id}.json`, { asOf: '2026-11-30', ...holdings(spec, top), facts: facts || {} });
  if (book) put(`rulebooks/${spec.id}.json`, book);
  // receipts
  if (book && facts && !book.annualNote) {
    const all = Object.keys(facts).sort(), nPub = PUBLISHED[spec.id] || all.length;
    const receipts = all.slice(0, nPub).map((month) => {
      const rt = rets.find((x) => x.month === month);
      return { month, issued: ISSUED(month), facts: facts[month], fundReturnPct: rt.fund, benchmarkReturnPct: rt.bench, categoryReturnPct: rt.cat, rules: Rules.build(facts[month], book, month, rets, (REASONS[spec.id] || {})[month] || {}) };
    });
    put(`receipts/${spec.id}.json`, { receipts, pending: all.slice(nPub) });
    const c = M.counts(receipts); summary.push(`${spec.id}: ${receipts.map((r) => M.monthStatus(r)[0]).join('')} on:${c.on} near:${c.near} expl:${c.explained} off:${c.off}`);
  }
  // ledger
  if (spec.process === 'full') {
    const l12 = rets.slice(-12).map((r) => r.fund), r = rng(spec.id === 'meridian-rules' ? 7 : 17);
    const pick = (lo, hi, step) => lo + Math.floor(r() * ((hi - lo) / step + 1)) * step;
    const inv = [], add = (kind, flows) => inv.push({ id: 'I' + String(inv.length + 1).padStart(2, '0'), kind, flows });
    for (let i = 0; i < 14; i++) { const fl = Array(12).fill(0); fl[0] = pick(20000, 200000, 5000); add('Lump sum, then held', fl); }
    for (let i = 0; i < 10; i++) { const a = pick(5000, 15000, 2500); add('Monthly savings', Array(12).fill(a)); }
    for (let i = 0; i < 10; i++) { const fl = Array(12).fill(0); fl[0] = pick(30000, 100000, 5000); fl[2] = pick(50000, 150000, 10000); const w = Ledger.walk(l12, fl); fl[4] = -Math.round(w.values[3] * 0.7 / 1000) * 1000; add('Added after gains, sold after the fall', fl); }
    for (let i = 0; i < 6; i++) { const fl = Array(12).fill(0); fl[0] = pick(30000, 80000, 5000); fl[8] = pick(40000, 100000, 10000); add('Topped up after the recovery', fl); }
    const per = inv.map((x) => ({ ...x, investorReturnPct: r2(Ledger.compare(l12, x.flows).investorPct) }));
    const fundPct = r2(Ledger.timeWeighted(l12) * 100), avg = r2(per.reduce((a, b) => a + b.investorReturnPct, 0) / per.length);
    put(`ledger/${spec.id}.json`, { note: 'Fictional investors. flows[t] is money added (+) or taken out (-) at the start of each of the 12 months, December 2025 to November 2026.', window: { from: '2025-12', to: '2026-11' }, workedExample: { returnsPct: [20, -10], flows: [100, 100], periodLabel: 'Year' }, defaults: { lumpSum: 100000, extraAmount: 100000, extraAtPeriod: 7 }, investors: per, aggregate: { n: per.length, fundReturnPct: fundPct, averageInvestorReturnPct: avg, gapPoints: r2(fundPct - avg) } });
  }
  const y1 = M.cum(rets.map((r) => r.fund), 12);
  console.log(spec.id.padEnd(18), 'months', String(age).padStart(3), '1y', y1.toFixed(2), age >= 36 ? '3y ' + M.cagr(rets.map((r) => r.fund), 3).toFixed(2) : '', age >= 60 ? '5y ' + M.cagr(rets.map((r) => r.fund), 5).toFixed(2) : '', 'fall', f.largestFall.depthPct, f.largestFall.lowMonthEnd, f.largestFall.recoveredMonthEnd);
}
console.log(summary.join('\n'));
