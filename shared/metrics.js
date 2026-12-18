/* Numbers derived from the data: statuses, returns, falls, Process Score, stress range. Node + browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Metrics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RANK = { on: 0, near: 1, explained: 2, off: 3 };
  const monthStatus = (r) => r.rules.reduce((w, x) => (RANK[x.status] > RANK[w] ? x.status : w), 'on');
  const counts = (receipts) => { const c = { on: 0, near: 0, explained: 0, off: 0 }; receipts.forEach((r) => c[monthStatus(r)]++); c.noGap = c.on + c.near; c.n = receipts.length; return c; };
  const isFullyOnRule = (r) => monthStatus(r) === 'on';
  const monthsOnRule = (receipts) => receipts.filter(isFullyOnRule).length;
  const gapCount = (receipts) => receipts.filter((r) => r.rules.some((x) => x.status === 'explained' || x.status === 'off')).length;

  // Returns are monthly percentages. cum = cumulative percent over the last n months.
  const cum = (rets, n) => (rets.slice(-n).reduce((a, r) => a * (1 + r / 100), 1) - 1) * 100;
  const cagr = (rets, years) => (Math.pow(1 + cum(rets, years * 12) / 100, 1 / years) - 1) * 100;
  const unitSeries = (rets, base = 100) => { const s = [base]; rets.forEach((r) => s.push(s[s.length - 1] * (1 + r / 100))); return s; };
  const drawdowns = (s) => { let pk = s[0]; return s.map((v) => { pk = Math.max(pk, v); return (v / pk - 1) * 100; }); };
  const recoveryIndex = (s, low, peak) => { for (let i = low + 1; i < s.length; i++) if (s[i] >= peak) return i; return -1; };
  // Largest peak-to-trough fall over a series of unit values. Indices are into s (0 = start).
  function largestFall(s) {
    let pk = 0, best = { depth: 0, peak: 0, low: 0 };
    for (let i = 1; i < s.length; i++) {
      if (s[i] > s[pk]) pk = i;
      const d = (s[i] / s[pk] - 1) * 100;
      if (d < best.depth) best = { depth: d, peak: pk, low: i };
    }
    best.recovery = best.depth === 0 ? -1 : recoveryIndex(s, best.low, s[best.peak]);
    return best;
  }

  // Illustrative fall of a fund when the market falls by m percent. Uses a beta-like sensitivity,
  // the share held in shares (rule band) and, once the cash trigger is reached, the cash target.
  function stressRange(m, p) {
    const beta = p.beta === undefined ? 1 : p.beta;
    const hi = m >= (p.r2TriggerFallPct || 999) ? Math.min(p.equityHigh, 100 - (p.cashTarget || 0)) : p.equityHigh;
    return { low: m * beta * p.equityLow / 100, high: m * beta * hi / 100 };
  }

  // Process Score: transparency and rule-following, never performance. Each component is explained.
  const EXPECTED_DOCS = ['scheme-document', 'factsheet', 'rulebook', 'change-log', 'receipts', 'investor-letter', 'glossary'];
  function processScore(D, asOf = '2026-11-30') {
    const f = D.fund, rb = D.rulebook, rec = D.receipts || [];
    const none = !rb && !rec.length;
    const mSince = Math.max(1, Math.min(12, f.monthsSinceLaunch || 12));
    const c = counts(rec), ok = rec.filter((r) => !r.rules.some((x) => x.status === 'off')).length;
    const chk = f.independentChecker, chkOk = chk && chk.date >= addMonths(asOf, -12) && chk.latestFinding;
    const own = f.managersOwnMoney ? f.managersOwnMoney.shareOfLiquidWealthPct : 0;
    const docs = (D.docIds || []);
    const have = EXPECTED_DOCS.filter((d) => d === 'receipts' ? docs.some((x) => x.startsWith('receipt-')) : docs.includes(d)).length;
    const hasTrigger = !!(rb && rb.rules.some((r) => r.kind === 'trailing'));
    const rbPts = !rb ? 0 : rb.annualNote ? 10 : 20;
    const parts = [
      { id: 'rulebook', label: 'Rulebook published as ranges, with a dated change log', max: 20, points: rbPts, detail: !rb ? 'No rulebook is published.' : rb.annualNote ? 'Rules are shared once a year in a note, without a dated change log. Half the points.' : 'The rules are published as ranges and every change is dated.' },
      { id: 'receipts', label: 'Monthly receipts published', max: 20, points: none ? 0 : 20 * Math.min(1, Math.min(12, rec.length) / mSince), detail: `${rec.length} receipts published in the last ${mSince} months since launch (counted up to 12).` },
      { id: 'onrule', label: 'Share of months on rule or explained', max: 20, points: rec.length ? 20 * ok / rec.length : 0, detail: rec.length ? `${ok} of ${rec.length} published months had no unexplained gap. Explained gaps count fully. An unexplained gap counts zero.` : 'No receipts yet.' },
      { id: 'ledger', label: 'Investor-return ledger published (from year two)', max: 10, points: D.ledger ? 10 : 0, detail: D.ledger ? 'Fund return is shown next to what investors earned.' : 'No ledger yet. It starts once a fund has been running for a year.' },
      { id: 'skin', label: "Managers' own money above the mandate", max: 10, points: Math.min(10, 10 * own / 15), detail: own ? `${own}% of the managers' liquid wealth. Full points at 15% or more.` : 'Not published.' },
      { id: 'check', label: 'Independent check in the last 12 months', max: 10, points: chkOk ? 10 : 0, detail: chkOk ? `${chk.name}, ${chk.date}. Finding published.` : 'No independent check published in the last 12 months.' },
      { id: 'trigger', label: 'Review trigger published and status shown', max: 5, points: hasTrigger ? 5 : 0, detail: hasTrigger ? 'The condition for a public review is published and its status is on every receipt.' : 'No public review trigger.' },
      { id: 'docs', label: 'Fall note and documents complete', max: 5, points: none ? 0 : 5 * have / EXPECTED_DOCS.length, detail: `${have} of ${EXPECTED_DOCS.length} expected documents are published.` },
    ].map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 }));
    const total = none ? 0 : Math.round(parts.reduce((a, p) => a + p.points, 0));
    return { total, none, parts };
  }
  function addMonths(date, n) { const d = new Date(date + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); }

  return { monthStatus, counts, isFullyOnRule, monthsOnRule, gapCount, cum, cagr, unitSeries, drawdowns, recoveryIndex, largestFall, stressRange, processScore, EXPECTED_DOCS, RANK };
});
