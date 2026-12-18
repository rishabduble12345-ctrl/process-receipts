/* Small calculations shared by the page, the server and the tests. Node + browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Metrics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // A month is "fully on rule" when none of its rules is a gap (off rule, whether or not explained).
  const isFullyOnRule = (r) => r.rules.every((x) => x.status === 'on' || x.status === 'near');
  const monthsOnRule = (receipts) => receipts.filter(isFullyOnRule).length;
  const gapCount = (receipts) => receipts.reduce((a, r) => a + r.rules.filter((x) => x.status === 'explained' || x.status === 'off').length, 0);
  const explainedGapCount = (receipts) => receipts.reduce((a, r) => a + r.rules.filter((x) => x.status === 'explained').length, 0);
  // Worst status of a month, for the timeline dots: explained/off > near > on.
  const monthStatus = (r) => (r.rules.some((x) => x.status === 'off') ? 'off' : r.rules.some((x) => x.status === 'explained') ? 'explained' : r.rules.some((x) => x.status === 'near') ? 'near' : 'on');
  // Unit value path starting at `base`, from monthly returns in percent. Index 0 is the start.
  function unitSeries(returnsPct, base = 100) { const out = [base]; for (const r of returnsPct) out.push(out[out.length - 1] * (1 + r / 100)); return out; }
  // Drawdown from the running peak at each point, as a negative percent.
  function drawdowns(series) { let peak = -Infinity; return series.map((v) => { peak = Math.max(peak, v); return (v / peak - 1) * 100; }); }
  // First index after `fromIdx` at which the series is back at or above `level`.
  const recoveryIndex = (series, fromIdx, level) => { for (let i = fromIdx + 1; i < series.length; i++) if (series[i] >= level) return i; return -1; };
  const excludesZero = (e) => e.low > 0 || e.high < 0;
  // Illustrative fall of the fund for a market fall: shares share (low..high) times the market fall.
  const stressRange = (marketFallPct, equityLow, equityHigh) => ({ low: marketFallPct * equityLow / 100, high: marketFallPct * equityHigh / 100 });
  return { isFullyOnRule, monthsOnRule, gapCount, explainedGapCount, monthStatus, unitSeries, drawdowns, recoveryIndex, excludesZero, stressRange };
});
