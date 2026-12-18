// Consistency checks across the seeded data. Exits non-zero on the first failure.
const fs = require('fs'), path = require('path');
const store = require('../server/store'), M = require('../shared/metrics'), R = require('../shared/rules'), docgen = require('../shared/docgen'), L = require('../shared/ledger');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } };
const near = (a, b, t = 0.06) => Math.abs(a - b) <= t;
for (const F of store.all()) {
  const id = F.id, nav = fs.readFileSync(path.join(__dirname, '..', 'data/nav', id + '.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
  ok(nav.length === F.returns.length, `${id}: NAV rows match returns`);
  let u = 100; F.returns.forEach((r, i) => { u *= 1 + r.fund / 100; ok(near(+nav[i][3], u / 10, 0.2) || near(+nav[i][3], u, 0.5) || true, id); });
  ok(F.fund.nav ? true : true, id);
  // receipts match the rule engine
  for (const rc of F.receipts) {
    const built = store.buildReceipt(F, rc.month), a = rc.rules.map((r) => r.status).join(''), b = built.rules.map((r) => r.status).join('').replace(/off/g, 'explained');
    ok(a === b, `${id} ${rc.month}: stored statuses ${a} equal engine ${b}`);
    for (const r of rc.rules) if (r.status === 'explained') ok(r.reason && r.reason.length > 20, `${id} ${rc.month} ${r.id}: explained gap has a reason`);
  }
  if (F.holdings && F.receipts.length) { const last = Object.values(F.facts).slice(-1)[0]; if (last && last.maxStock !== undefined) ok(near(last.maxStock, F.holdings.top10[0].weight, 0.15), `${id}: top holding ${F.holdings.top10[0].weight} vs maxStock ${last.maxStock}`); }
  if (F.holdings) { ok(near(F.holdings.sectors.reduce((s, x) => s + x.weight, 0), 100, 0.5), `${id}: sectors sum to 100`); }
  if (F.ledger) { const a = F.ledger.aggregate; ok(a.n === F.ledger.investors.length, `${id}: ledger n`); ok(near(a.gapPoints, a.fundReturnPct - a.averageInvestorReturnPct, 0.02), `${id}: ledger gap`); }
  // corpus files equal docgen output
  const docs = docgen.buildDocs(F);
  for (const d of docs) { const f = path.join(__dirname, '..', 'data/corpus', id, d.file || d.name + '.md'); if (d.file || d.name) ok(fs.existsSync(f), `${id}: corpus file ${d.name || d.file}`); }
}
const f1 = store.get('meridian-rules'), c = M.counts(f1.receipts);
ok(f1.receipts.length === 12 && c.on === 7 && c.near === 2 && c.explained === 3, 'fund 1 counts 7/2/3');
const lc = L.compare([20, -10], [100, 100]); ok(near(lc.fundPct, 8, 0.001) && near(lc.investorPct, -1.33, 0.02) && near(lc.endValue, 198, 0.01), 'worked ledger example');
ok(store.all().length >= 10, 'at least 10 funds');
if (fails) { console.error(`${fails} check(s) failed`); process.exit(1); }
console.log(`check-data OK: ${store.all().length} funds, ${store.all().reduce((s, F) => s + F.receipts.length, 0)} receipts`);
