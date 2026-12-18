/* Ledger maths. Works in Node (require) and in the browser (window.Ledger).
   Convention: period t runs from boundary t to boundary t+1. flows[t] is money
   the investor adds (+) or takes out (-) at the START of period t.            */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ledger = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Fund return (time-weighted): chain the period returns. Money flows do not matter.
  function timeWeighted(returnsPct) {
    return returnsPct.reduce((acc, r) => acc * (1 + r / 100), 1) - 1; // fraction
  }

  // Walk the investor's account. Returns value after each period and money put in so far.
  function walk(returnsPct, flows) {
    let value = 0, put = 0, taken = 0;
    const values = [], putIn = [];
    returnsPct.forEach((r, t) => {
      const f = flows[t] || 0;
      value += f;
      if (f > 0) put += f; else taken -= f;
      value *= 1 + r / 100;
      values.push(value);
      putIn.push(put - taken);
    });
    return { values, putIn, endValue: value, totalIn: put, totalOut: taken };
  }

  // Investor return (money-weighted / IRR): the single steady rate y-1 per period that
  // turns the same deposits into the same ending value. Reported over the whole span.
  function investorReturn(returnsPct, flows) {
    const n = returnsPct.length;
    const w = walk(returnsPct, flows);
    const g = (y) => {
      let s = 0;
      for (let t = 0; t < n; t++) s += (flows[t] || 0) * Math.pow(y, n - t);
      return s - w.endValue;
    };
    if (w.totalIn <= 0) return { ...w, cumulative: null, perPeriod: null };
    let lo = 0.05, hi = 3, glo = g(lo), ghi = g(hi);
    if (glo * ghi > 0) return { ...w, cumulative: null, perPeriod: null };
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2, gm = g(mid);
      if (glo * gm <= 0) { hi = mid; ghi = gm; } else { lo = mid; glo = gm; }
    }
    const y = (lo + hi) / 2;
    return { ...w, perPeriod: y - 1, cumulative: Math.pow(y, n) - 1 };
  }

  // Convenience: both numbers side by side, in percent.
  function compare(returnsPct, flows) {
    const fund = timeWeighted(returnsPct) * 100;
    const inv = investorReturn(returnsPct, flows);
    const investor = inv.cumulative === null ? null : inv.cumulative * 100;
    return {
      fundPct: fund,
      investorPct: investor,
      gapPoints: investor === null ? null : fund - investor,
      endValue: inv.endValue, totalIn: inv.totalIn, totalOut: inv.totalOut,
      values: inv.values, putIn: inv.putIn,
    };
  }

  return { timeWeighted, walk, investorReturn, compare };
});
