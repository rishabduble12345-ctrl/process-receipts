/* Rule engine used to build and verify monthly receipts. Node + browser.
   Rules are data: each rule has a kind (band, cap, min, cashFloor, trailing) and dated versions. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const monthLabel = (m) => { const [y, mo] = m.split('-'); return MONTHS[Number(mo) - 1] + ' ' + y; };
  const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
  const fill = (t, o) => String(t).replace(/\{(\w+)\}/g, (_, k) => (o[k] === undefined ? '' : o[k]));

  function versionAt(rule, date) { let v = rule.versions[0]; for (const x of rule.versions) if (x.from <= date) v = x; return v; }
  const rulesAt = (rulebook, date) => rulebook.rules.map((r) => ({ ...r, ...versionAt(r, date), versions: undefined }));

  // Fund against its category average over the last `window` months up to index idx.
  function trailing(returns, idx, window) {
    const start = Math.max(0, idx - window + 1);
    let f = 1, b = 1;
    for (let i = start; i <= idx; i++) { f *= 1 + returns[i].fund / 100; b *= 1 + returns[i].cat / 100; }
    return { months: idx - start + 1, gapPoints: (f - b) * 100, fundPct: (f - 1) * 100, catPct: (b - 1) * 100 };
  }
  function edgeStatus(value, min, max, margin) {
    if (value < min || value > max) return 'off';
    if (value - min < margin || max - value < margin) return 'near';
    return 'on';
  }
  const cashTarget = (p, breadth) => { for (const t of p.tiers) if (t.below === undefined || breadth < t.below) return t.target; return p.tiers[p.tiers.length - 1].target; };

  // The band drawn on a range bar for a rule version (no fund value).
  function band(rule, v) {
    const p = v.params, [smin, smax] = rule.scale || [0, 100];
    if (rule.kind === 'band') return { min: smin, max: smax, lo: p.min, hi: p.max, allowed: v.range };
    if (rule.kind === 'cap') return { min: smin, max: smax, lo: 0, hi: p.max, target: p.max, allowed: v.range };
    if (rule.kind === 'min') return { min: smin, max: smax, lo: p.min, hi: smax, target: p.min, allowed: v.range };
    if (rule.kind === 'cashFloor') return { min: smin, max: smax, lo: 0, hi: smax, target: p.tiers[0].target, allowed: v.range };
    return { min: -10, max: 10, lo: -p.gapPoints, hi: 10, target: -p.gapPoints, allowed: v.range };
  }

  // facts: monthly numbers for the fund. Returns one row per rule.
  function evaluate(facts, rulebook, month, returns) {
    const date = monthEnd(month), idx = returns.findIndex((r) => r.month === month), out = [];
    for (const rule of rulebook.rules) {
      const v = versionAt(rule, date), p = v.params, u = rule.unit === undefined ? '%' : rule.unit;
      const val = rule.fact ? facts[rule.fact] : null;
      let said, did, gap = 0, gapText = 'No gap', status = 'on', viz = band(rule, v);
      const fmt = (x) => (rule.decimals === 0 ? String(Math.round(x)) : f1(x));
      if (rule.kind === 'band' || rule.kind === 'min' || rule.kind === 'cap') {
        const lo = rule.kind === 'cap' ? -Infinity : p.min, hi = rule.kind === 'min' ? Infinity : p.max;
        said = fill(rule.said, p); did = fill(rule.did, { v: fmt(val) });
        status = edgeStatus(val, lo === -Infinity ? -1e9 : lo, hi === Infinity ? 1e9 : hi, p.nearMargin);
        const edge = Math.min(lo === -Infinity ? 1e9 : val - lo, hi === Infinity ? 1e9 : hi - val);
        if (status === 'off') { gap = val > hi ? val - hi : lo - val; gapText = `${fmt(gap)}${u === '%' ? ' points' : ' ' + u.trim()} ${rule.kind === 'cap' ? 'above the cap' : rule.kind === 'min' ? 'below the floor' : 'outside the range'}`; }
        else if (status === 'near') gapText = `No gap. ${fmt(edge)}${u === '%' ? ' points' : ' ' + u.trim()} from the edge`;
        viz = { ...viz, value: val, unit: u, valueText: `${fmt(val)}${u === '%' ? '%' : ' ' + u.trim()}` };
      } else if (rule.kind === 'cashFloor') {
        const target = cashTarget(p, facts.breadth), weak = facts.breadth < p.tiers[0].below;
        said = weak
          ? `Only ${facts.breadth}% of tracked stocks were above their 200-day average (the trigger is below ${p.tiers[0].below}%), so cash should rise toward ${target}%.`
          : `${facts.breadth}% of tracked stocks were above their 200-day average. That is not below ${p.tiers[0].below}%, so cash only needed to be about ${target}%.`;
        did = `Cash was ${f1(facts.cash)}%.`;
        gap = Math.max(0, target - facts.cash);
        status = gap <= p.onGap ? 'on' : gap <= p.nearGap ? 'near' : 'off';
        if (gap > 0) gapText = `${f1(gap)} points below the ${target}% asked for`;
        viz = { ...viz, lo: Math.max(0, target - p.onGap), target, value: facts.cash, unit: '%', valueText: `${f1(facts.cash)}%`, allowed: `about ${target}% or more` };
      } else if (rule.kind === 'trailing') {
        const t = trailing(returns, idx, p.months), behind = -t.gapPoints;
        said = `Review the approach in public if the fund trails its category average by more than ${p.gapPoints} points over ${p.months} months.`;
        did = t.gapPoints >= 0 ? `Over the last ${t.months} months the fund was ${f1(t.gapPoints)} points ahead of its category average.` : `Over the last ${t.months} months the fund was ${f1(behind)} points behind its category average.`;
        if (behind > p.gapPoints) { status = 'off'; gap = behind - p.gapPoints; gapText = `${f1(gap)} points past the trigger`; }
        else if (behind > p.gapPoints - p.nearMargin) { status = 'near'; gapText = `No gap. ${f1(p.gapPoints - behind)} points from the trigger`; }
        viz = { ...viz, value: Math.max(-10, Math.min(10, t.gapPoints)), unit: ' pts', allowed: `no more than ${p.gapPoints} points behind`, valueText: `${t.gapPoints >= 0 ? '+' : '\u2212'}${f1(Math.abs(t.gapPoints))} pts` };
      }
      out.push({ id: rule.id, title: rule.title, said, did, gap: Math.round(gap * 10) / 10, gapText, status, viz });
    }
    return out;
  }
  // Same rows with reasons applied: an off-rule row with a written reason becomes "explained".
  function build(facts, rulebook, month, returns, reasons = {}) {
    return evaluate(facts, rulebook, month, returns).map((r) => {
      const reason = reasons[r.id] || null;
      const { viz, ...rest } = r;
      return { ...rest, status: r.status === 'off' && reason ? 'explained' : r.status, reason: r.status === 'off' || r.status === 'explained' ? reason : null };
    });
  }
  return { MONTHS, f1, monthLabel, monthEnd, versionAt, rulesAt, trailing, evaluate, build, band, cashTarget };
});
