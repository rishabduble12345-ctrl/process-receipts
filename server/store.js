// Loads every fund's data into memory and derives the numbers shown everywhere (list, fund page, feeds, assistant).
const fs = require('fs'), path = require('path');
const Rules = require('../shared/rules'), M = require('../shared/metrics');
const DATA = path.join(__dirname, '..', 'data');
const rd = (rel) => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));
const has = (rel) => fs.existsSync(path.join(DATA, rel));
const ORDER = ['meridian-rules', 'meridian-steady', 'northwind-flexi', 'northwind-large', 'northwind-mid', 'cedar-growth', 'cedar-value', 'cedar-balanced', 'meridian-liquid', 'northwind-index50'];
const AS_OF = '2026-11-30';

function readNav(id) {
  const lines = fs.readFileSync(path.join(DATA, `nav/${id}.csv`), 'utf8').trim().split('\n').slice(1);
  return lines.map((l) => { const [month, fund, bench, cat, nav, bnav] = l.split(','); return { month, fund: +fund, bench: +bench, cat: +cat, nav: +nav, benchNav: +bnav }; });
}
const FUNDS = {};
function load() {
  for (const id of ORDER) {
    const f = rd(`funds/${id}.json`), h = rd(`holdings/${id}.json`);
    const rb = has(`rulebooks/${id}.json`) ? rd(`rulebooks/${id}.json`) : null;
    const rc = has(`receipts/${id}.json`) ? rd(`receipts/${id}.json`) : { receipts: [], pending: [] };
    FUNDS[id] = { id, fund: f, rulebook: rb, receipts: rc.receipts, pending: rc.pending, returns: readNav(id), ledger: has(`ledger/${id}.json`) ? rd(`ledger/${id}.json`) : null, holdings: h, facts: h.facts || {} };
  }
}
load();
const docgen = require('../shared/docgen');
for (const id of ORDER) { const F = FUNDS[id]; F.docIds = docgen.buildDocs(F).map((d) => d.id).concat(F.rulebook || F.receipts.length ? ['glossary'] : []); }
// Console state (drafts and sign-offs) lives only in memory and in runtime/state.json. Published receipts join the fund.
const RUNTIME = path.join(__dirname, '..', 'runtime'), STATE_FILE = path.join(RUNTIME, 'state.json');
let state = { drafts: {}, published: {}, lab: [], notes: [] };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch (e) { /* first run */ }
const saveState = () => { try { fs.mkdirSync(RUNTIME, { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(state)); } catch (e) { /* read-only disk is fine */ } };
for (const [key, r] of Object.entries(state.published)) { const [id] = key.split('|'); const F = FUNDS[id]; if (F && !F.receipts.some((x) => x.month === r.month)) { F.receipts.push(r); F.receipts.sort((a, b) => a.month.localeCompare(b.month)); F.pending = F.pending.filter((m) => m !== r.month); } }

const get = (id) => FUNDS[id] || null;
const all = () => ORDER.map((id) => FUNDS[id]);
const hasRecord = (F) => !!(F.rulebook || F.receipts.length);
const rets = (F) => F.returns.map((r) => r.fund);
function listRow(F) {
  const r = rets(F), n = r.length, f = F.fund;
  const ps = M.processScore({ ...F, docIds: F.docIds || [] }, AS_OF);
  const last = F.receipts[F.receipts.length - 1];
  const bench = F.returns.map((x) => x.bench), cat = F.returns.map((x) => x.cat);
  return {
    id: F.id, name: f.name, house: f.house, category: f.category, launched: f.launched, ageMonths: n, sizeCrore: f.sizeCrore, expense: f.fees.yearlyFeePct, risk: f.risk,
    nav: F.returns[n - 1].nav, ret1y: n >= 12 ? M.cum(r, 12) : null, ret3y: n >= 36 ? M.cagr(r, 3) : null, ret5y: n >= 60 ? M.cagr(r, 5) : null,
    cat1y: n >= 12 ? M.cum(cat, 12) : null, bench1y: n >= 12 ? M.cum(bench, 12) : null, stars: f.stars, processLevel: f.processLevel, hasRecord: hasRecord(F),
    score: ps.total, receiptCount: F.receipts.length, latestMonth: last ? last.month : null, latestStatus: last ? M.monthStatus(last) : null, counts: M.counts(F.receipts),
    fall: f.largestFall.depthPct, ownMoney: f.managersOwnMoney ? f.managersOwnMoney.shareOfLiquidWealthPct : null, checked: !!f.independentChecker,
  };
}
const list = () => all().map(listRow);
// Receipt for a month, built by the rule engine from that month's facts plus written reasons.
function buildReceipt(F, month, reasons = {}) {
  const facts = F.facts[month]; if (!facts || !F.rulebook) return null;
  const rt = F.returns.find((x) => x.month === month);
  return { month, issued: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 6)).toISOString().slice(0, 10), facts, fundReturnPct: rt.fund, benchmarkReturnPct: rt.bench, categoryReturnPct: rt.cat, rules: Rules.build(facts, F.rulebook, month, F.returns, reasons) };
}
module.exports = { get, all, list, listRow, hasRecord, buildReceipt, ORDER, AS_OF, DATA, state, saveState, rets };
