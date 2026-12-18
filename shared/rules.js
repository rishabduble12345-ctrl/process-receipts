/* Rule checks used to build and verify monthly receipts. Node + browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const monthLabel = (m) => { const [y, mo] = m.split('-'); return MONTHS[Number(mo) - 1] + ' ' + y; };
  const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };

  // The version of a rule in force on a date (YYYY-MM-DD).
  function versionAt(rule, date) {
    let v = rule.versions[0];
    for (const x of rule.versions) if (x.from <= date) v = x;
    return v;
  }
  const rulesAt = (rulebook, date) => rulebook.rules.map((r) => ({ ...r, ...versionAt(r, date), versions: undefined }));

  // Fund vs benchmark over the last `window` months up to index idx.
  function trailing(returns, idx, window) {
    const start = Math.max(0, idx - window + 1);
    let f = 1, b = 1;
    for (let i = start; i <= idx; i++) { f *= 1 + returns[i].fund / 100; b *= 1 + returns[i].bench / 100; }
    return { months: idx - start + 1, gapPoints: (f - b) * 100, fundPct: (f - 1) * 100, benchPct: (b - 1) * 100 };
  }

  function edgeStatus(value, min, max, margin) {
    if (value < min || value > max) return 'off';
    if (value - min < margin || max - value < margin) return 'near';
    return 'on';
  }

  // facts: {breadth, equity, cash, maxStock, turnover}. Returns one row per rule.
  function evaluate(facts, rulebook, month, returns) {
    const date = monthEnd(month);
    const idx = returns.findIndex((r) => r.month === month);
    const out = [];
    for (const rule of rulebook.rules) {
      const v = versionAt(rule, date), p = v.params;
      let said, did, gap = 0, gapText = 'No gap', status = 'on', viz;
      if (rule.id === 'R1') {
        viz = { min: 0, max: 100, lo: p.min, hi: p.max, value: facts.equity, unit: '%', allowed: `${p.min}% to ${p.max}%`, valueText: `${f1(facts.equity)}%` };
        said = `Equity between ${p.min}% and ${p.max}%.`;
        did = `Equity was ${f1(facts.equity)}%.`;
        status = edgeStatus(facts.equity, p.min, p.max, p.nearMargin);
        if (status === 'off') { gap = facts.equity > p.max ? facts.equity - p.max : p.min - facts.equity; gapText = `${f1(gap)} points outside the range`; }
        else if (status === 'near') gapText = `No gap. ${f1(Math.min(facts.equity - p.min, p.max - facts.equity))} points from the edge`;
      } else if (rule.id === 'R2') {
        const trig = facts.breadth < p.breadthBelow;
        did = `Cash was ${f1(facts.cash)}%.`;
        viz = trig ? { min: 0, max: 12, lo: p.targetCash - p.onGap, hi: 12, target: p.targetCash, value: facts.cash, unit: '%', allowed: `about ${p.targetCash}% or more`, valueText: `${f1(facts.cash)}%` } : { min: 0, max: 12, lo: 0, hi: 12, value: facts.cash, unit: '%', allowed: 'no rise needed', valueText: `${f1(facts.cash)}%` };
        if (trig) {
          said = `Only ${facts.breadth}% of tracked stocks were above their 200-day average (the trigger is below ${p.breadthBelow}%), so cash should rise toward ${p.targetCash}%.`;
          gap = Math.max(0, p.targetCash - facts.cash);
          status = gap <= p.onGap ? 'on' : gap <= p.nearGap ? 'near' : 'off';
          if (gap > 0) gapText = `${f1(gap)} points below the ${p.targetCash}% asked for`;
        } else {
          said = `${facts.breadth}% of tracked stocks were above their 200-day average. That is not below ${p.breadthBelow}%, so cash did not need to rise.`;
        }
      } else if (rule.id === 'R3') {
        viz = { min: 0, max: 12, lo: 0, hi: p.max, target: p.max, value: facts.maxStock, unit: '%', allowed: `up to ${p.max}%`, valueText: `${f1(facts.maxStock)}%` };
        said = `No single stock above ${p.max}% of the fund.`;
        did = `The largest stock was ${f1(facts.maxStock)}%.`;
        if (facts.maxStock > p.max) { status = 'off'; gap = facts.maxStock - p.max; gapText = `${f1(gap)} points above the cap`; }
        else if (p.max - facts.maxStock < p.nearMargin) { status = 'near'; gapText = `No gap. ${f1(p.max - facts.maxStock)} points under the cap`; }
      } else if (rule.id === 'R4') {
        viz = { min: 0, max: 250, lo: p.min, hi: p.max, value: facts.turnover, unit: '%', allowed: `${p.min}% to ${p.max}%`, valueText: `${facts.turnover}%` };
        said = `Yearly turnover between ${p.min}% and ${p.max}%.`;
        did = `Yearly turnover pace was ${facts.turnover}%.`;
        status = edgeStatus(facts.turnover, p.min, p.max, p.nearMargin);
        if (status === 'off') { gap = facts.turnover > p.max ? facts.turnover - p.max : p.min - facts.turnover; gapText = `${f1(gap)} points outside the range`; }
        else if (status === 'near') gapText = `No gap. ${f1(Math.min(facts.turnover - p.min, p.max - facts.turnover))} points from the edge`;
      } else if (rule.id === 'R5') {
        const t = trailing(returns, idx, p.months);
        const behind = -t.gapPoints;
        viz = { min: -10, max: 10, lo: -p.gapPoints, hi: 10, target: -p.gapPoints, value: Math.max(-10, Math.min(10, t.gapPoints)), unit: ' pts', allowed: `no more than ${p.gapPoints} points behind`, valueText: `${t.gapPoints >= 0 ? '+' : '\u2212'}${f1(Math.abs(t.gapPoints))} pts` };
        said = `Review the approach in public if the fund trails its category benchmark by more than ${p.gapPoints} points over ${p.months} months.`;
        did = t.gapPoints >= 0
          ? `Over the last ${t.months} months the fund was ${f1(t.gapPoints)} points ahead of the benchmark.`
          : `Over the last ${t.months} months the fund was ${f1(behind)} points behind the benchmark.`;
        if (behind > p.gapPoints) { status = 'off'; gap = behind - p.gapPoints; gapText = `${f1(gap)} points past the trigger`; }
        else if (behind > p.gapPoints - p.nearMargin) { status = 'near'; gapText = `No gap. ${f1(p.gapPoints - behind)} points from the trigger`; }
      }
      out.push({ id: rule.id, title: rule.title, said, did, gap: Math.round(gap * 10) / 10, gapText, status, viz });
    }
    return out;
  }

  return { MONTHS, f1, monthLabel, monthEnd, versionAt, rulesAt, trailing, evaluate };
});
