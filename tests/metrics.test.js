const test = require('node:test'), assert = require('node:assert');
const M = require('../shared/metrics'), R = require('../shared/rules');
const fs = require('fs'), path = require('path');
const J = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8'));
test('9 of 12 months fully on rule, 3 gaps, all explained', () => {
  const rec = J('receipts.json').receipts;
  assert.strictEqual(M.monthsOnRule(rec), 9); assert.strictEqual(M.gapCount(rec), 3); assert.strictEqual(M.explainedGapCount(rec), 3);
});
test('unit series and drawdown: 9.3% fall in March 2026, recovered in June', () => {
  const ret = J('returns.json').months.slice(-12), s = M.unitSeries(ret.map((r) => r.fund)), dd = M.drawdowns(s);
  const lowIdx = dd.indexOf(Math.min(...dd));
  assert.strictEqual(ret[lowIdx - 1].month, '2026-03');
  assert.ok(Math.abs(dd[lowIdx] + 9.3) < 0.01);
  const rec = M.recoveryIndex(s, lowIdx, s[lowIdx - 1]);
  assert.strictEqual(ret[rec - 1].month, '2026-06');
});
test('excludesZero matches the survey', () => {
  const ex = J('survey.json').effects.filter(M.excludesZero).map((e) => e.key);
  assert.deepStrictEqual(ex, ['process', 'active', 'stars']);
});
test('stress range uses the equity limits', () => { const r = M.stressRange(20, 65, 95); assert.ok(Math.abs(r.low - 13) < 1e-9 && Math.abs(r.high - 19) < 1e-9); });
test('rule viz is attached and inside its scale', () => {
  const rb = J('rulebook.json'), ret = J('returns.json').months;
  for (const r of J('receipts.json').receipts) for (const x of R.evaluate(r.facts, rb, r.month, ret)) { assert.ok(x.viz, x.id); assert.ok(x.viz.value >= x.viz.min && x.viz.value <= x.viz.max, `${r.month} ${x.id}`); }
});
