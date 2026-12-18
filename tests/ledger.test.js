const test = require('node:test'), assert = require('node:assert');
const L = require('../shared/ledger');
test('worked example: fund +8%, investor about -1%, gap about 9 points', () => {
  const c = L.compare([20, -10], [100, 100]);
  assert.ok(Math.abs(c.fundPct - 8) < 1e-9);
  assert.strictEqual(c.totalIn, 200);
  assert.ok(Math.abs(c.endValue - 198) < 1e-9);
  assert.ok(c.investorPct > -1.5 && c.investorPct < -1.0, 'investor ' + c.investorPct);
  assert.ok(c.gapPoints > 9 && c.gapPoints < 9.5, 'gap ' + c.gapPoints);
});
test('lump sum only: investor return equals fund return', () => {
  const c = L.compare([5, -3, 2], [1000, 0, 0]);
  assert.ok(Math.abs(c.investorPct - c.fundPct) < 1e-6);
});
test('no money in gives no investor return', () => assert.strictEqual(L.compare([1, 2], [0, 0]).investorPct, null));
test('adding money before a fall lowers investor return below fund return', () => {
  const c = L.compare([2, -9, 4], [100, 100, 0]); assert.ok(c.investorPct < c.fundPct);
});
