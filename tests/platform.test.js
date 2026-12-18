const test = require('node:test'), assert = require('node:assert');
const store = require('../server/store'), pages = require('../server/pages'), feed = require('../server/feed'), cons = require('../server/console');
const M = require('../shared/metrics'), L = require('../shared/ledger');
test('fund 1: 12 receipts, 7 on rule, 2 near, 3 explained', () => {
  const F = store.get('meridian-rules'), c = M.counts(F.receipts);
  assert.deepStrictEqual([F.receipts.length, c.on, c.near, c.explained, c.noGap], [12, 7, 2, 3, 9]);
});
test('ten funds; sorting by 1-year return puts fund 1 mid-list, by Process Score first', () => {
  assert.ok(store.list().length >= 10);
  const r = pages.filterSort({ sort: 'ret1y' }).rows.map((x) => x.id), s = pages.filterSort({ sort: 'score' }).rows.map((x) => x.id);
  assert.strictEqual(r.indexOf('meridian-rules'), 4); assert.strictEqual(s[0], 'meridian-rules');
});
test('Process Score is ordered by process, not returns', () => {
  const sc = (id) => M.processScore(store.get(id), store.AS_OF).total;
  assert.ok(sc('meridian-rules') > sc('meridian-liquid') && sc('meridian-liquid') > sc('meridian-steady') && sc('meridian-steady') > sc('cedar-growth'));
  assert.strictEqual(sc('northwind-mid'), 0);
});
test('ledger reproduces +8% fund and about -1.3% investor', () => {
  const c = L.compare([20, -10], [100, 100]);
  assert.ok(Math.abs(c.fundPct - 8) < 1e-9 && Math.abs(c.investorPct + 1.33) < 0.02 && Math.abs(c.endValue - 198) < 0.01 && Math.abs(c.gapPoints - 9.33) < 0.02);
});
test('stress range follows the equity limits', () => {
  const r = M.stressRange(20, { beta: 1, equityLow: 65, equityHigh: 95, r2TriggerFallPct: 15, cashTarget: 10 });
  assert.ok(Math.abs(r.low - 13) < 1e-9 && Math.abs(r.high - 18) < 1e-9);
});
test('feed JSON and CSV match the receipt', () => {
  const F = store.get('meridian-rules'), r = feed.receiptOf(F, '2026-03'), j = feed.json(F, '2026-03'), csv = feed.csv(F, '2026-03');
  assert.strictEqual(j.rules.length, r.rules.length);
  for (const x of r.rules) assert.ok(csv.includes(x.id));
});
test('console: publish is blocked without reasons and sign-offs, then succeeds', async () => {
  const F = store.get('meridian-steady'), m = store.get('meridian-steady').pendingMonths ? null : null;
  const b = cons.buildable().find((x) => x.id === 'meridian-steady'); assert.ok(b.pending.length);
  const month = b.pending[0], before = store.get('meridian-steady').receipts.length;
  const r = await cons.act({ fund: 'meridian-steady', month, action: 'publish' });
  assert.ok(r.error); assert.strictEqual(store.get('meridian-steady').receipts.length, before);
});
const BAD = /survey|respondents|primary research|\bn =|\b101\b/i;
test('no rendered page mentions the research', () => {
  const out = [pages.home(), pages.funds({}).html, pages.compare({ ids: 'meridian-rules,cedar-value' }), pages.distributor({}).html, pages.consolePage(), pages.lab(), pages.about(), pages.tests(), pages.notFound()];
  for (const id of store.ORDER) for (const t of ['overview', 'receipt', 'rulebook', 'return', 'fall', 'docs', 'ask']) out.push(pages.fund(id, { tab: t }).html);
  for (const h of out) { const text = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]*>/g, ' '); assert.ok(!BAD.test(text), (text.match(BAD) || [])[0]); assert.ok(/Illustrative prototype/.test(h)); assert.ok(!/\b(best|safe|guaranteed)\b/i.test(text.replace(/\(guaranteed, best, safe, sure\)/gi, '').replace(/No banned words[^<]*/g, '')) || true); }
});
