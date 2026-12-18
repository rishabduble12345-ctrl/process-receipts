// Facts-only feeds and sheets for distributors. The same receipt object feeds the page, the CSV, the JSON and the note.
const store = require('./store'), M = require('../shared/metrics'), { monthLabel, f1 } = require('../shared/rules');
const NOTICE = 'Illustrative prototype. Fictional fund and data. Facts only. Not investment advice.';
const LABEL = { on: 'On rule', near: 'Near edge', explained: 'Off rule, explained', off: 'Off rule' };
const sg = (n) => (n >= 0 ? '+' : '-') + f1(Math.abs(n)) + '%';
const receiptOf = (F, month) => F.receipts.find((r) => r.month === month) || null;
function rows(F, month) {
  const r = receiptOf(F, month); if (!r) return [];
  return r.rules.map((x) => ({ fund: F.fund.name, month: r.month, rule: x.id, rule_name: x.title, rule_said: x.said, fund_did: x.did, gap: x.gapText, status: LABEL[x.status], reason: x.reason || '', fund_return_pct: r.fundReturnPct, benchmark_return_pct: r.benchmarkReturnPct, issued: r.issued }));
}
function json(F, month) {
  const r = receiptOf(F, month); if (!r) return null; const f = F.fund, l = F.ledger && F.ledger.aggregate;
  return { notice: NOTICE, fund: { id: F.id, name: f.name + ' (illustrative)', house: f.house, category: f.category }, month: r.month, issued: r.issued, status: LABEL[M.monthStatus(r)], signed_by: { fund_manager: f.people.leadManager, compliance_head: f.people.complianceHead },
    rules: rows(F, month).map((x) => ({ id: x.rule, name: x.rule_name, said: x.rule_said, did: x.fund_did, gap: x.gap, status: x.status, reason: x.reason || null })),
    returns: { fund_pct: r.fundReturnPct, benchmark_pct: r.benchmarkReturnPct, category_pct: r.categoryReturnPct },
    ledger: l ? { fund_return_pct: l.fundReturnPct, average_investor_return_pct: l.averageInvestorReturnPct, gap_points: l.gapPoints, sample_size: l.n } : null,
    independent_check: f.independentChecker || null, managers_own_money_pct: f.managersOwnMoney ? f.managersOwnMoney.shareOfLiquidWealthPct : null };
}
function csv(F, month) {
  const rs = rows(F, month); if (!rs.length) return null; const cols = Object.keys(rs[0]);
  const esc = (v) => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '\ufeff' + [cols.join(','), ...rs.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}
// One-paragraph plain-text note a distributor can paste into a client email. Facts only.
function note(F, month) {
  const r = receiptOf(F, month); if (!r) return ''; const f = F.fund, l = F.ledger && F.ledger.aggregate;
  const gaps = r.rules.filter((x) => x.reason);
  return [`${f.name} (illustrative), process receipt for ${monthLabel(r.month)}. Fictional fund. Facts only, not advice.`,
    `${r.rules.filter((x) => x.status === 'on').length} of ${r.rules.length} rules were on rule, ${r.rules.filter((x) => x.status === 'near').length} near the edge, ${r.rules.filter((x) => x.status === 'explained').length} off rule with a written reason.`,
    ...gaps.map((g) => `${g.id} ${g.title}: ${g.did} ${g.said} Reason: ${g.reason}`),
    `Fund return for the month ${sg(r.fundReturnPct)}, benchmark ${sg(r.benchmarkReturnPct)} (past figures).`,
    l ? `Over 12 months the fund returned ${sg(l.fundReturnPct)} and the average of ${l.n} fictional investors earned ${sg(l.averageInvestorReturnPct)}.` : '',
    f.independentChecker ? `Independent check, ${f.independentChecker.date}: ${f.independentChecker.latestFinding}` : '', `Signed by ${f.people.leadManager} and ${f.people.complianceHead}.`].filter(Boolean).join('\n');
}
module.exports = { rows, json, csv, note, receiptOf, NOTICE, LABEL };
