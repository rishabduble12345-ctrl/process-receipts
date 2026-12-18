/* Fails (exit 1) if the numbers in /data disagree with each other. */
const fs = require('fs'), path = require('path');
const Rules = require('../shared/rules'), Ledger = require('../shared/ledger');
const D = path.join(__dirname, '..', 'data');
const J = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const { f1, monthLabel } = Rules;

function run() {
  const errs = [], err = (m) => errs.push(m);
  const fund = J('fund.json'), rb = J('rulebook.json'), rec = J('receipts.json').receipts, ret = J('returns.json').months, led = J('ledger.json');
  const corp = (f) => fs.readFileSync(path.join(D, 'corpus', f), 'utf8');
  const sign = (n) => (n >= 0 ? '+' : '-') + f1(Math.abs(n)) + '%';

  // returns: contiguous months, 18 since launch
  ret.forEach((r, i) => { if (i) { const [y, m] = ret[i - 1].month.split('-').map(Number); const nx = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; if (r.month !== nx) err(`returns: gap before ${r.month}`); } });
  if (ret.length !== 18) err(`returns: expected 18 months, found ${ret.length}`);
  if (ret[0].month !== fund.launched.slice(0, 7)) err('returns: first month is not the launch month');

  // change log
  rb.changeLog.forEach((c) => {
    const d = (new Date(c.published) - new Date(c.effective)) / 864e5;
    if (d !== rb.publishDelayDays) err(`change log ${c.id}: published ${d} days after effective, expected ${rb.publishDelayDays}`);
    const r = rb.rules.find((x) => x.id === c.rule); if (!r || !r.versions.some((v) => v.from === c.effective)) err(`change log ${c.id}: no rule version starts on ${c.effective}`);
  });

  // receipts vs returns and rules
  const last12 = ret.slice(-12);
  if (rec.length !== 12) err('receipts: expected 12 months');
  rec.forEach((r, i) => {
    const m = last12[i];
    if (!m || m.month !== r.month) return err(`receipts[${i}] month ${r.month} does not match returns`);
    if (r.fundReturnPct !== m.fund || r.benchmarkReturnPct !== m.bench) err(`${r.month}: receipt returns differ from returns.json`);
    const calc = Rules.evaluate(r.facts, rb, r.month, ret);
    calc.forEach((c) => {
      const s = r.rules.find((x) => x.id === c.id);
      if (!s) return err(`${r.month}: missing ${c.id}`);
      for (const k of ['said', 'did', 'gapText', 'gap']) if (s[k] !== c[k]) err(`${r.month} ${c.id}: ${k} is "${s[k]}", recomputed "${c[k]}"`);
      const want = c.status === 'off' && s.reason ? 'explained' : c.status;
      if (s.status !== want) err(`${r.month} ${c.id}: status ${s.status}, recomputed ${want}`);
      if (c.status === 'off' && !s.reason) err(`${r.month} ${c.id}: off rule with no reason`);
    });
  });
  const gapMonths = rec.filter((r) => r.rules.some((x) => x.status === 'explained')).length;
  if (gapMonths !== 3) err(`receipts: expected 3 months with gaps, found ${gapMonths}`);

  // fall and recovery
  const min = ret.reduce((a, b) => (b.fund < a.fund ? b : a));
  if (Math.abs(min.fund) !== fund.largestFall.depthPct || min.month !== fund.largestFall.lowMonthEnd) err('fund.json largestFall does not match the lowest month in returns.json');
  const lo = ret.findIndex((r) => r.month === fund.largestFall.lowMonthEnd); let lvl = 1, rcv = null;
  for (let i = lo; i < ret.length; i++) { lvl *= 1 + ret[i].fund / 100; if (i > lo && lvl >= 1 && !rcv) rcv = ret[i].month; }
  if (rcv !== fund.largestFall.recoveredMonthEnd) err(`recovery month is ${rcv}, fund.json says ${fund.largestFall.recoveredMonthEnd}`);

  // ledger
  const r12 = last12.map((r) => r.fund), tw = Ledger.timeWeighted(r12) * 100;
  if (led.investors.length !== 40) err('ledger: expected 40 investors');
  const inv = led.investors.map((i) => { if (i.flows.length !== 12) err(`${i.id}: flows must have 12 entries`); const c = Ledger.compare(r12, i.flows); if (c.investorPct === null || c.endValue <= 0) err(`${i.id}: cannot compute return`); else if (Math.abs(c.investorPct - i.investorReturnPct) > 0.011) err(`${i.id}: stored return ${i.investorReturnPct}, recomputed ${c.investorPct.toFixed(2)}`); return c.investorPct; });
  const avg = inv.reduce((a, b) => a + b, 0) / inv.length, a = led.aggregate;
  if (Math.abs(a.fundReturnPct - tw) > 0.011) err(`ledger aggregate fund return ${a.fundReturnPct} vs ${tw.toFixed(2)}`);
  if (Math.abs(a.averageInvestorReturnPct - avg) > 0.02) err(`ledger aggregate investor return ${a.averageInvestorReturnPct} vs ${avg.toFixed(2)}`);
  if (a.n !== led.investors.length) err('ledger aggregate n wrong');
  const w = Ledger.compare(led.workedExample.returnsPct, led.workedExample.flows);
  if (Math.abs(w.fundPct - 8) > 1e-9 || w.endValue.toFixed(6) !== '198.000000') err('worked example does not give +8% and 198');

  // corpus agrees with data
  const files = fs.readdirSync(path.join(D, 'corpus'));
  if ((corp('glossary.md').match(/^## /gm) || []).length !== 15) err('glossary must have 15 terms');
  rec.forEach((r) => {
    const t = corp(`receipt-${r.month}.md`);
    if (!t.includes(`Fund return for ${monthLabel(r.month)}: ${sign(r.fundReturnPct)}`)) err(`${r.month}: receipt text return differs`);
    r.rules.forEach((x) => { if (!t.includes(x.did) || !t.includes(x.said)) err(`${r.month} ${x.id}: receipt text differs from receipts.json`); });
  });
  const fs_ = corp('factsheet.md'), t12 = Rules.trailing(ret, ret.length - 1, 12);
  if (!fs_.includes(`${fund.fees.yearlyFeePct}%`)) err('factsheet fee differs');
  if (!fs_.includes(`${fund.largestFall.depthPct}%`)) err('factsheet fall differs');
  if (!fs_.includes(sign(t12.fundPct))) err('factsheet 12-month return differs');
  if (!fs_.includes(sign(a.fundReturnPct)) || !fs_.includes(sign(a.averageInvestorReturnPct))) err('factsheet ledger line differs');
  if (!corp('investor-letter.md').includes(`${fund.largestFall.depthPct}%`)) err('investor letter fall differs');
  if (!corp('rulebook.md').includes(rb.rules.map((r) => Rules.versionAt(r, '2026-12-01').sentence)[2])) err('rulebook.md differs from rulebook.json');
  files.forEach((f) => { const m = corp(f).match(/\b(best|safe|sure|guarantee[ds]?|guarantees)\b/i); if (m) err(`${f}: contains banned word "${m[0]}"`); });
  return errs;
}
module.exports = { run };
if (require.main === module) {
  const e = run();
  if (e.length) { console.error('DATA CHECK FAILED:\n- ' + e.join('\n- ')); process.exit(1); }
  console.log('Data check passed: returns, receipts, rules, fall, ledger and corpus agree.');
}
