/* HTML views. Pure functions: data in, HTML string out. Used by the server for the first paint
   and by the browser for every live update, so the numbers can never differ. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'), require('./ledger'), require('./metrics'));
  else root.Views = factory(root.Rules, root.Ledger, root.Metrics);
})(typeof self !== 'undefined' ? self : this, function (Rules, Ledger, M) {
  const { f1, monthLabel, MONTHS } = Rules;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MINUS = '\u2212';
  const sgn = (n, d = 1) => (n >= 0 ? '+' : MINUS) + Math.abs(n).toFixed(d) + '%';
  const sgnPts = (n, d = 1) => (n >= 0 ? '+' : MINUS) + Math.abs(n).toFixed(d);
  const rs = (n) => 'Rs ' + Math.round(n).toLocaleString('en-IN');
  const mon3 = (m) => MONTHS[Number(m.slice(5)) - 1].slice(0, 3);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- icons: thin 1.5px stroke, inline, no external files ----
  const P = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
    rules: '<path d="M4 7h16M4 12h10M4 17h13"/><circle cx="19" cy="12" r="1.5"/>', receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    ledger: '<path d="M4 19V5M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>', shield: '<path d="M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5L16 9.5"/>',
    source: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4M10 12h6M10 16h6"/>', ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>', user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.5-6 7-6s6.2 2 7 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V5a1 1 0 011-1h9"/>',
    menu: '<path d="M4 8h16M4 16h16"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>', book: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>', person: '<circle cx="12" cy="9" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/>', send: '<path d="M4 12l16-8-6 16-3-7z"/>', flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n]}</svg>`;
  const STATUS = { on: { label: 'On rule', icon: 'check' }, near: { label: 'Near edge', icon: 'alert' }, explained: { label: 'Off rule, explained', icon: 'info' }, off: { label: 'Off rule', icon: 'alert' } };
  const chip = (s, pulse) => `<span class="chip ${s}${pulse ? ' pulse' : ''}">${icon(STATUS[s].icon)}<span>${STATUS[s].label}</span></span>`;
  const count = (v, dec = 0, suffix = '', prefix = '') => `<span data-count="${v}" data-dec="${dec}" data-suffix="${esc(suffix)}" data-prefix="${esc(prefix)}">${prefix}${Number(v).toFixed(dec)}${suffix}</span>`;
  const latest = (D) => D.receipts[D.receipts.length - 1];
  const monthIndex = (D, m) => D.returns.findIndex((r) => r.month === m);

  // ---- range bar: the allowed band, the rule's target tick and where the fund was ----
  function rangeBar(v, opts = {}) {
    if (!v) return '';
    const pos = (x) => clamp((x - v.min) / (v.max - v.min) * 100, 0, 100);
    const lo = pos(v.lo), hi = pos(v.hi);
    const label = `Allowed: ${v.allowed}.` + (opts.marker === false ? '' : ` The fund was at ${v.valueText}.`);
    return `<div class="rbar" role="img" aria-label="${esc(label)}"><div class="rbar-track"><span class="rbar-band" style="left:${lo}%;width:${hi - lo}%"></span>` +
      (v.target !== undefined ? `<span class="rbar-tick" style="left:${pos(v.target)}%"></span>` : '') +
      (opts.marker === false ? '' : `<span class="rbar-marker" style="left:${pos(v.value)}%"><i></i></span>`) + `</div><div class="rbar-cap"><span>Allowed: ${esc(v.allowed)}</span>${opts.marker === false ? '' : `<b>Fund: ${esc(v.valueText)}</b>`}</div></div>`;
  }

  // ---- receipt ----
  function vizFor(D, r) { const live = Rules.evaluate(r.facts, D.rulebook, r.month, D.returns); return Object.fromEntries(live.map((x) => [x.id, x.viz])); }
  function receiptRow(x, viz, opts = {}) {
    const main = `<div class="rr-main"><div class="rr-id"><span class="rid">${x.id}</span><span class="rr-title">${esc(x.title)}</span></div><p class="rr-said">${esc(x.said)}</p></div>` +
      `<div class="rr-mid">${opts.compact ? '' : rangeBar(viz)}<p class="rr-did">${esc(x.did)}${x.gap ? ` <span class="rr-gap">Gap: ${esc(x.gapText)}.</span>` : ''}</p></div><div class="rr-end">${chip(x.status, opts.pulse)}${x.reason && !opts.compact ? `<span class="rr-more">Why? ${icon('arrow')}</span>` : ''}</div>`;
    if (x.reason && !opts.compact) return `<details class="rrow s-${x.status}" open><summary class="rr-sum">${main}</summary><div class="rr-reason"><b>Reason, in writing</b><p>${esc(x.reason)}</p></div></details>`;
    return `<div class="rrow s-${x.status}${opts.compact ? ' compact' : ''}"><div class="rr-sum">${main}</div></div>`;
  }
  function receiptDoc(D, month, opts = {}) {
    const r = D.receipts.find((x) => x.month === month) || latest(D), v = vizFor(D, r), P_ = D.fund.people;
    return `<article class="rdoc" aria-label="Receipt for ${monthLabel(r.month)}"><header class="rdoc-h"><div><p class="eyebrow-s">Process receipt</p><p class="rdoc-t">${monthLabel(r.month)}</p><p class="muted">${esc(D.fund.name)} · Issued ${r.issued}</p></div>
      <div class="rdoc-ret"><span class="muted small">Fund this month</span><b class="tnum">${sgn(r.fundReturnPct)}</b><span class="muted small tnum">Benchmark ${sgn(r.benchmarkReturnPct)}</span></div></header>
      <div class="rrows">${r.rules.map((x) => receiptRow(x, v[x.id], { pulse: opts.pulse, compact: opts.compact })).join('')}</div>
      <footer class="rdoc-f"><p><b>Prepared by Operations.</b> Signed by the fund manager, ${esc(P_.leadManager)}, and the compliance head, ${esc(P_.complianceHead)}.</p><p class="muted small">Past figures. Not a promise of future returns.</p></footer></article>`;
  }
  function timeline(D, month) {
    return `<div class="scrub" role="group" aria-label="Choose a month">${D.receipts.map((r) => { const s = M.monthStatus(r);
      return `<button class="dot s-${s}" type="button" data-month="${r.month}" aria-pressed="${r.month === month}" aria-label="${monthLabel(r.month)}: ${STATUS[s].label}"><span class="dot-pt"></span><span class="dot-m">${mon3(r.month)}</span></button>`; }).join('')}</div>
      <p class="scrub-key" aria-hidden="true"><span><i class="k on"></i>On rule</span><span><i class="k near"></i>Near edge</span><span><i class="k explained"></i>Off rule, explained</span></p>`;
  }
  const receiptPanel = (D, month) => `<div class="panel-head"><div><h3>Month by month</h3><p class="muted">Pick a month. Each rule shows what it said, what the fund did, and the gap.</p></div><button class="btn ghost sm" type="button" data-print="receipt">${icon('download')}Download PDF</button></div>${timeline(D, month)}<div id="receipt-doc" class="print-area" aria-live="polite">${receiptDoc(D, month)}</div>`;

  // ---- fund header ----
  function fundHeader(D) {
    const f = D.fund, on = M.monthsOnRule(D.receipts), n = D.receipts.length, C = 2 * Math.PI * 38;
    return `<div class="fh"><div class="fh-main"><p class="eyebrow-s">${esc(f.category)}</p><h2>${esc(f.name)}</h2>
      <dl class="fh-stats"><div><dt>Fund size</dt><dd class="tnum">Rs ${f.sizeCrore} crore</dd></div><div><dt>Benchmark</dt><dd>${esc(f.benchmark.replace(' (fictional)', ''))}</dd></div><div><dt>Yearly fee</dt><dd class="tnum">${f.fees.yearlyFeePct}%</dd></div><div><dt>Launched</dt><dd class="tnum">${f.launched}</dd></div><div><dt>Exit fee</dt><dd>1% in year one</dd></div></dl></div>
      <div class="fh-score" role="img" aria-label="Process score: on rule ${on} of ${n} months"><svg viewBox="0 0 96 96" width="116" height="116" aria-hidden="true"><circle cx="48" cy="48" r="38" fill="none" stroke="var(--hair)" stroke-width="8"/><circle class="ring" cx="48" cy="48" r="38" fill="none" stroke="var(--emerald)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(C * on / n).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 48 48)"/></svg>
      <div><p class="eyebrow-s">Process score</p><p class="score"><b class="tnum">${on}</b> of ${n}</p><p class="muted small">months fully on rule</p></div></div></div>`;
  }

  // ---- rulebook ----
  const dayNum = (d) => Math.round(new Date(d + 'T00:00:00Z').getTime() / 864e5);
  const dayStr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  function rulesAsOf(D, date) {
    const rb = D.rulebook;
    return rb.rules.map((r) => {
      const v = Rules.versionAt(r, date), p = v.params, ch = rb.changeLog.find((c) => c.rule === r.id && c.effective === v.from);
      const viz = r.id === 'R1' ? { min: 0, max: 100, lo: p.min, hi: p.max, allowed: v.range.replace(' of the fund', '') } : r.id === 'R2' ? { min: 0, max: 12, lo: 0, hi: 12, target: p.targetCash, allowed: 'cash rises toward 10% in weak markets' } : r.id === 'R3' ? { min: 0, max: 12, lo: 0, hi: p.max, target: p.max, allowed: `up to ${p.max}%` } : r.id === 'R4' ? { min: 0, max: 250, lo: p.min, hi: p.max, allowed: `${p.min}% to ${p.max}% a year` } : { min: -10, max: 10, lo: -p.gapPoints, hi: 10, target: -p.gapPoints, allowed: `no more than ${p.gapPoints} points behind` };
      return `<article class="rcard"><div class="rr-id"><span class="rid">${r.id}</span><h4>${esc(r.title)}</h4></div><p class="rcard-s">${esc(v.sentence)}</p>${rangeBar(viz, { marker: false })}<p class="rcard-w"><b>Why it exists.</b> ${esc(r.why)}</p>${ch ? `<p class="small muted">Changed on ${ch.effective}. ${ch.published > date ? `Not yet public on this date. Published ${ch.published}.` : `Published ${ch.published}.`}</p>` : ''}</article>`;
    }).join('');
  }
  function rulebookPanel(D, date) {
    const rb = D.rulebook, lo = dayNum(D.fund.launched), hi = dayNum(rb.published);
    return `<div class="panel-head"><div><h3>The rules, as ranges</h3><p class="muted">Ranges say what the fund will not do. They do not give away how it picks stocks.</p></div></div>
    <div class="asof"><label for="asof">View rulebook as of <b id="asof-val" class="tnum">${date}</b></label><input id="asof" type="range" min="${lo}" max="${hi}" step="1" value="${dayNum(date)}"><div class="asof-cap"><span>${D.fund.launched}</span><span>${rb.published}</span></div></div>
    <div id="rules-asof" class="rcards" aria-live="polite">${rulesAsOf(D, date)}</div>
    <h3 class="mt">Every rule change is dated</h3><p class="muted">Changes are published ${rb.publishDelayDays} days after they take effect.</p>
    <ol class="vtl">${rb.changeLog.map((c) => `<li><span class="vtl-dot"></span><div><p class="eyebrow-s">${c.effective} · Rule ${c.rule}</p><p><b>${esc(c.old)}</b> ${icon('arrow', 'inl')} <b>${esc(c.new)}</b></p><p class="muted">${esc(c.reason)}</p><p class="small muted">Published ${c.published}, ${rb.publishDelayDays} days later.</p></div></li>`).join('')}</ol>`;
  }

  // ---- investor-return ledger ----
  function ledgerState(D, preset) {
    const l = D.ledger;
    if (preset === 'meridian') return { preset, label: 'Month', returns: D.returns.slice(-12).map((r) => r.fund), lump: l.defaults.lumpSum, extra: l.defaults.extraAmount, at: l.defaults.extraAtPeriod, max: 500000, step: 10000 };
    return { preset: 'worked', label: 'Year', returns: l.workedExample.returnsPct.slice(), lump: l.workedExample.flows[0], extra: l.workedExample.flows[1], at: 2, max: 300, step: 10 };
  }
  function ledgerControls(D, S) {
    return `<div class="inputs">${S.returns.map((r, i) => `<div><label for="lr${i}">${S.label} ${i + 1} return (%)</label><input id="lr${i}" data-i="${i}" type="number" step="0.1" min="-99" value="${r}" inputmode="decimal"></div>`).join('')}</div>`;
  }
  function ledgerResult(D, S) {
    const n = S.returns.length, flows = Array(n).fill(0); flows[0] = S.lump; flows[S.at - 1] += S.extra;
    const c = Ledger.compare(S.returns, flows);
    if (c.investorPct === null) return '<p class="muted">Put some money in to see the result.</p>';
    const series = M.unitSeries(S.returns), W = 480, H = 300, px = 30, pr = 20, pt = 40, pb = 46;
    const lo = Math.min(...series) * 0.92, hi = Math.max(...series) * 1.08, X = (i) => px + (W - px - pr) * i / n, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const line = series.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${X(n)},${H - pb} L${X(0)},${H - pb} Z`;
    const marks = flows.map((f, t) => f ? `<g class="fmark"><line x1="${X(t)}" x2="${X(t)}" y1="${pt - 8}" y2="${H - pb}" /><circle cx="${X(t)}" cy="${Y(series[t])}" r="6"/><text x="${clamp(X(t), 30, W - 30)}" y="${pt - 16}" text-anchor="${t === 0 ? 'start' : t === n - 1 ? 'end' : 'middle'}">${rs(f)} in</text></g>` : '').join('');
    const xl = series.map((_, i) => (n <= 12 && (i === 0 || i === n || n <= 6 || i % 2 === 0)) ? `<text x="${X(i)}" y="${H - 18}" text-anchor="middle" class="axl">${i === 0 ? 'Start' : S.label.slice(0, 1) + i}</text>` : '').join('');
    const scaleL = -10, scaleH = Math.max(20, Math.ceil(Math.max(c.fundPct, c.investorPct) / 5) * 5 + 5), sc = (v) => clamp((v - scaleL) / (scaleH - scaleL) * 100, 0, 100);
    const steps = []; let v = 0; S.returns.forEach((r, t) => { const before = v + flows[t]; v = before * (1 + r / 100); steps.push(`${S.label} ${t + 1}: ${flows[t] ? `add ${rs(flows[t])}, ` : ''}${rs(before)} × ${(1 + r / 100).toFixed(4)} = ${rs(v)}`); });
    return `<div class="ledger-nums"><div class="lnum"><p class="eyebrow-s">Fund return</p><p class="big tnum" data-live>${sgn(c.fundPct)}</p><p class="muted small">Time-weighted. Ignores when money moved.</p></div>
      <div class="lnum you"><p class="eyebrow-s">Your return</p><p class="big tnum" data-live>${sgn(c.investorPct)}</p><p class="muted small">Money-weighted. Counts when you added money.</p></div></div>
      <div class="gapviz" role="img" aria-label="The fund returned ${sgn(c.fundPct)}. Your return was ${sgn(c.investorPct)}. The gap is ${c.gapPoints.toFixed(1)} percentage points."><div class="gv-track"><span class="gv-zero" style="left:${sc(0)}%"></span><span class="gv-br" style="left:${sc(Math.min(c.fundPct, c.investorPct))}%;width:${Math.abs(sc(c.fundPct) - sc(c.investorPct))}%"><b>Gap ${c.gapPoints.toFixed(1)} points</b></span><span class="gv-dot fund" style="left:${sc(c.fundPct)}%"></span><span class="gv-dot you" style="left:${sc(c.investorPct)}%"></span></div><div class="gv-cap"><span><i class="k fund"></i>Fund ${sgn(c.fundPct)}</span><span><i class="k you"></i>You ${sgn(c.investorPct)}</span></div></div>
      <p class="ledger-line">You put in <b class="tnum">${rs(c.totalIn)}</b> and ended with <b class="tnum">${rs(c.endValue)}</b>.</p>
      <figure class="chartfig"><svg class="chart area draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fund unit value over ${n} ${S.label.toLowerCase()}s, starting at 100 and ending at ${series[n].toFixed(1)}. Markers show when you added money."><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2DD4A7" stop-opacity=".35"/><stop offset="1" stop-color="#2DD4A7" stop-opacity="0"/></linearGradient></defs>
      <line x1="${px}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="axis"/><path d="${area}" fill="url(#ag)" class="area-fill"/><path d="${line}" class="area-line" pathLength="1" fill="none"/>${marks}${xl}
      <text x="${X(n)}" y="${Y(series[n]) - 12}" text-anchor="end" class="endl">${series[n].toFixed(1)}</text></svg>
      <figcaption class="summary">Fund unit value, starting at 100. The fund ended at ${series[n].toFixed(1)}, a return of ${sgn(c.fundPct)}. Your own return was ${sgn(c.investorPct)} because ${S.extra > 0 ? `you added ${rs(S.extra)} at the start of ${S.label.toLowerCase()} ${S.at}, so more of your money was in the fund when it fell` : 'you added no extra money'}. Illustration of method.</figcaption></figure>
      <details class="math"><summary>Show the arithmetic</summary><p>${steps.join('<br>')}</p><p>Your return is the one steady rate per ${S.label.toLowerCase()} that turns what you put in, at the times you put it in, into ${rs(c.endValue)}. Over the whole period that is ${sgn(c.investorPct, 2)}.</p></details>`;
  }
  function ledgerPanel(D, S) {
    const a = D.ledger.aggregate, sc = (v) => clamp((v + 2) / 16 * 100, 0, 100);
    return `<div class="panel-head"><div><h3>The fund's return is not always your return</h3><p class="muted">Investors add and remove money at different times. A fall hurts more if you added money just before it. This shows both numbers side by side.</p></div><span class="badge">Illustration of method</span></div>
    <div class="ledger-grid"><div class="ledger-in card"><div class="seg" role="radiogroup" aria-label="Example"><label><input type="radio" name="preset" value="worked" checked><span>Show me: +20% then ${MINUS}10%</span></label><label><input type="radio" name="preset" value="meridian"><span>Fund's last 12 months</span></label></div>
      <div id="ledger-ctl"><div class="slide"><label for="lump">Put in at the start <b id="lump-v" class="tnum">${rs(S.lump)}</b></label><input id="lump" type="range" min="0" max="${S.max}" step="${S.step}" value="${S.lump}"></div>
      <div class="slide"><label for="extra">Add later <b id="extra-v" class="tnum">${rs(S.extra)}</b></label><input id="extra" type="range" min="0" max="${S.max}" step="${S.step}" value="${S.extra}"></div>
      <fieldset class="timing"><legend>Add it at the start of</legend><div id="at" class="chips">${S.returns.map((_, i) => i ? `<button type="button" class="tchip" data-at="${i + 1}" aria-pressed="${S.at === i + 1}">${S.label.slice(0, 1)}${i + 1}</button>` : '').join('')}</div></fieldset>
      <details class="edit"><summary>Edit the fund returns</summary><div id="ledger-returns">${ledgerControls(D, S)}</div></details></div></div>
      <div id="ledger-out" class="ledger-out card" aria-live="polite">${ledgerResult(D, S)}</div></div>
    <div class="card agg"><div><p class="eyebrow-s">Across ${a.n} fictional investors · Illustration of method</p><h4>The average investor earned less than the fund.</h4>
      <p class="muted">Over the 12 months to November 2026 the fund returned ${sgn(a.fundReturnPct, 2)}. The average investor return was ${sgn(a.averageInvestorReturnPct, 2)}, a gap of ${a.gapPoints.toFixed(2)} points, based on ${a.n} fictional investors. Some added money before the March fall and sold after it. Others saved a little each month.</p></div>
      <div class="gapviz" role="img" aria-label="Fund ${sgn(a.fundReturnPct)}. Average investor ${sgn(a.averageInvestorReturnPct)}."><div class="gv-track"><span class="gv-zero" style="left:${sc(0)}%"></span><span class="gv-br" style="left:${sc(a.averageInvestorReturnPct)}%;width:${sc(a.fundReturnPct) - sc(a.averageInvestorReturnPct)}%"><b>${a.gapPoints.toFixed(1)} pts</b></span><span class="gv-dot fund" style="left:${sc(a.fundReturnPct)}%"></span><span class="gv-dot you" style="left:${sc(a.averageInvestorReturnPct)}%"></span></div><div class="gv-cap"><span><i class="k fund"></i>Fund ${sgn(a.fundReturnPct)}</span><span><i class="k you"></i>Average investor ${sgn(a.averageInvestorReturnPct)}</span></div></div></div>`;
  }

  // ---- fall note ----
  function fallChart(D) {
    const ret = D.returns.slice(-12), s = M.unitSeries(ret.map((r) => r.fund)), dd = M.drawdowns(s), low = dd.indexOf(Math.min(...dd));
    let pk = 0; for (let i = 0; i < low; i++) if (s[i] >= s[pk]) pk = i;
    const rec = M.recoveryIndex(s, low, s[pk]), n = s.length - 1, W = 480, H = 300, px = 20, pr = 16, pt = 40, pb = 46;
    const lo = Math.min(...s) * 0.97, hi = Math.max(...s) * 1.03, X = (i) => px + (W - px - pr) * i / n, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const line = s.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const seg = []; for (let i = pk; i <= (rec > 0 ? rec : n); i++) seg.push([X(i), Y(s[i])]);
    const shade = `M${X(pk)},${Y(s[pk])} ` + seg.slice(1).map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${X(rec > 0 ? rec : n)},${Y(s[pk])} Z`;
    const xl = ret.map((r, i) => (i % 3 === 0 || i === 11) ? `<text x="${X(i + 1)}" y="${H - 18}" text-anchor="middle" class="axl">${mon3(r.month)}</text>` : '').join('');
    const depth = Math.abs(dd[low]);
    return `<figure class="chartfig"><svg class="chart fallc draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fund unit value from December 2025 to November 2026. It fell ${depth.toFixed(1)}% from the end of February to the end of March 2026 and was back at its previous high by the end of ${monthLabel(ret[rec - 1].month).split(' ')[0]}."><line x1="${px}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="axis"/>
      <line x1="${X(pk)}" x2="${X(n)}" y1="${Y(s[pk])}" y2="${Y(s[pk])}" class="peak"/><path d="${shade}" class="fall-fill"/><path d="${line}" class="area-line" pathLength="1" fill="none"/>
      <circle cx="${X(low)}" cy="${Y(s[low])}" r="6" class="low"/><text x="${X(low)}" y="${Y(s[low]) + 26}" text-anchor="middle" class="lowl">${MINUS}${depth.toFixed(1)}%</text>
      <text x="${X(pk)}" y="${Y(s[pk]) - 10}" text-anchor="middle" class="axl">High</text>${rec > 0 ? `<circle cx="${X(rec)}" cy="${Y(s[rec])}" r="5" class="rec"/><text x="${X(rec)}" y="${Y(s[rec]) - 12}" text-anchor="middle" class="reclbl">Back by ${mon3(ret[rec - 1].month)}</text>` : ''}${xl}</svg>
      <figcaption class="summary">Fund unit value, starting at 100 at the end of November 2025. The shaded area is the fall and recovery: ${depth.toFixed(1)}% over four weeks to the end of March 2026, back at its earlier high by the end of ${monthLabel(ret[rec - 1].month).split(' ')[0]} 2026. Past figures only. Not a promise.</figcaption></figure>`;
  }
  const RULE_ROWS = [['R2', 'Cash', 'Rises toward 10% once fewer than 40% of tracked stocks are above their 200-day average.'], ['R1', 'Equity', 'Stays between 65% and 95%.'], ['R3', 'Stock cap', 'Unchanged at 8% of the fund.'], ['R5', 'Public review', 'If the fund trails its category by more than 5 points over 12 months, it reviews its approach in public.']];
  function stressInit(D, m = 20) {
    const st = D.fund.stress, r = M.stressRange(m, st.equityLow, st.equityHigh), pos = (v) => clamp(v / 40 * 100, 0, 100);
    return `<div class="stress"><label for="stress">If the market fell by <b class="tnum" id="s-m">${m}%</b></label><input type="range" id="stress" min="5" max="40" step="1" value="${m}">
      <div class="s-out"><div><p class="eyebrow-s">The fund's fall would be roughly</p><p class="big tnum" id="s-range">${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%</p></div>
      <div class="s-axis" role="img" aria-label="Illustrative range of the fund's fall" id="s-axis"><div class="s-track"><span class="s-band" id="s-band" style="left:${pos(r.low)}%;width:${pos(r.high) - pos(r.low)}%"></span><span class="s-mk" id="s-mk" style="left:${pos(m)}%"></span></div><div class="s-ticks"><span>0%</span><span>10%</span><span>20%</span><span>30%</span><span>40%</span></div></div></div>
      <ul class="s-rules" id="s-rules">${RULE_ROWS.map(([id, nm, tx]) => `<li class="${id === 'R2' && m >= st.r2TriggerFallPct ? 'hot' : ''}" data-rule="${id}"><span class="rid">${id}</span><b class="s-nm">${nm}</b>${id === 'R2' ? `<span class="s-flag" id="s-flag">${m >= st.r2TriggerFallPct ? 'Responds' : 'Not yet'}</span>` : '<span></span>'}<p class="s-tx muted">${esc(tx)}</p></li>`).join('')}</ul>
      <p class="summary" id="s-sum">How this is worked out: the fund holds between ${st.equityLow}% and ${st.equityHigh}% in shares (rule R1). If the market falls ${m}%, the shares part falls about as much, so the whole fund falls about ${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%. Other holdings are assumed flat. This is arithmetic from the rules, an illustration and not a forecast. Basis for the cash trigger: ${esc(st.basis)}</p></div>`;
  }
  const fallPanel = (D) => { const f = D.fund.largestFall;
    return `<div class="panel-head"><div><h3>Read this before you invest</h3><p class="muted">Funds fall. Here is what happened last time, and what the rules would do next time.</p></div></div>
    <div class="fall-stats"><div class="stat"><p class="eyebrow-s">Largest fall so far</p><p class="big tnum">${MINUS}${count(f.depthPct, 1, '%')}</p><p class="muted small">over four weeks, to the end of March 2026</p></div><div class="stat"><p class="eyebrow-s">Recovery</p><p class="big">Recovered</p><p class="muted small">Back at its earlier high by the end of June 2026</p></div><div class="stat"><p class="eyebrow-s">What the rules do in a fall</p><p class="big sm">Raise cash toward 10%</p><p class="muted small">The cap on any single stock stays the same.</p></div></div>
    ${fallChart(D)}<div class="card mt"><h4>What if the market fell by...</h4><p class="notice">An illustration from the rules, not a forecast. Real falls can differ.</p>${stressInit(D)}</div>
    <div class="card warnbox"><h4>${icon('alert')} Who should not use this fund</h4><ul>${D.fund.whoShouldNotUse.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`; };

  const VIEWS = [['receipt', 'Receipt'], ['rulebook', 'Rulebook'], ['ledger', 'Investor return'], ['fall', 'Before you invest']];
  function fundSection(D) {
    const m = latest(D).month, asof = D.rulebook.published;
    return `<section id="fund" class="sec fund"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">The fund page</p><h2>The record, <em>in the open</em></h2><p class="lede">This is what an investor sees before choosing. The signature page is the process receipt.</p></div>
      <div class="card fundcard reveal">${fundHeader(D)}<div class="seg-wrap"><div class="segc" role="tablist" aria-label="Fund page views">${VIEWS.map(([id, l], i) => `<button class="segb" role="tab" id="seg-${id}" aria-controls="panel-${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-view="${id}">${l}</button>`).join('')}</div></div>
      <div id="panel-receipt" class="fpanel" role="tabpanel" aria-labelledby="seg-receipt">${receiptPanel(D, m)}</div>
      <div id="panel-rulebook" class="fpanel" role="tabpanel" aria-labelledby="seg-rulebook" hidden>${rulebookPanel(D, asof)}</div>
      <div id="panel-ledger" class="fpanel" role="tabpanel" aria-labelledby="seg-ledger" hidden>${ledgerPanel(D, ledgerState(D, 'worked'))}</div>
      <div id="panel-fall" class="fpanel" role="tabpanel" aria-labelledby="seg-fall" hidden>${fallPanel(D)}</div></div></div></section>`;
  }

  // ---- evidence ----
  const evTrack = (v, min, max) => clamp((v - min) / (max - min) * 100, 0, 100);
  function evidence(D) {
    const S = D.survey, ef = Object.fromEntries(S.effects.map((e) => [e.key, e]));
    const maxStated = Math.max(...S.statedImportance.map((x) => x.pct)), maxEff = 12;
    const dumb = S.statedImportance.map((a) => {
      const e = a.effectKey ? ef[a.effectKey] : null, right = a.pct / maxStated * 100, left = e ? e.points / maxEff * 100 : null, P_ = (x) => (x + 40) / 140 * 100;
      const lo = left === null ? right : Math.min(left, right), hi = Math.max(left === null ? right : left, right);
      return `<li class="db"><div class="db-h"><b>${esc(a.label)}</b><span class="db-v"><span class="said">Said ${a.pct}%</span>${e ? `<span class="did">Picked ${sgnPts(e.points)} pts</span>` : '<span class="nt">Not tested</span>'}</span></div>
        <div class="db-track" aria-hidden="true"><span class="db-zero" style="left:${P_(0)}%"></span>${e ? `<span class="db-line" style="left:${P_(lo)}%;width:${P_(hi) - P_(lo)}%"></span>` : ''}${e ? `<span class="db-dot did" style="left:${P_(left)}%"></span>` : ''}<span class="db-dot said" style="left:${P_(right)}%"></span></div></li>`;
    }).join('');
    const wh = S.effects.map((e) => { const z = M.excludesZero(e), P_ = (v) => evTrack(v, -10, 20);
      return `<li class="wh ${z ? 'sig' : ''}"><div class="db-h"><b>${esc(e.label)}</b><span class="db-v"><span class="tnum">${sgnPts(e.points)} pts</span><span class="${z ? 'ok' : 'nt'}">${z ? 'Excludes zero' : 'Includes zero'}</span></span></div>
        <div class="wh-track" aria-hidden="true"><span class="db-zero" style="left:${P_(0)}%"></span><span class="wh-whisk" style="left:${P_(e.low)}%;width:${P_(e.high) - P_(e.low)}%"></span><span class="wh-dot" style="left:${P_(e.points)}%"></span></div><p class="small mute2 tnum">95% interval ${sgnPts(e.low)} to ${sgnPts(e.high)}</p></li>`; }).join('');
    const bars = (items, opt = {}) => `<ul class="ebars">${items.map((i) => `<li class="${i.weak ? 'weak' : ''}"><div class="db-h"><span>${esc(i.label)}</span><b class="tnum">${i.pct}%</b></div><div class="eb-track"><span class="eb-fill draw-w" style="width:${i.pct / (opt.max || 100) * 100}%"></span></div></li>`).join('')}</ul>`;
    const t = S.timing;
    return `<section id="evidence" class="sec dark evidence"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">${esc(S.label)}</p><h2>What 101 investors <em>told us</em></h2><p class="lede">We asked people what they say matters, then measured what actually changed which fund they picked.</p></div>
      <div class="ev-grid">
      <article class="ev reveal wide"><h3>What people say is not what they pick</h3><p class="ev-sub">Each dot is scaled to its own strongest result. Read the labels for the real numbers.</p><p class="legend"><span><i class="k said"></i>Said it matters (rated 4 or 5)</span><span><i class="k did"></i>Changed the pick (points)</span></p><ul class="dumb">${dumb}</ul><p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal wide"><h3>A visible process beats a star rating</h3><p class="ev-sub">Change in the share picking a fund, in points, with 95% intervals. Green means the interval excludes zero.</p><ul class="whisk">${wh}</ul><p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal"><h3>Why people picked their last fund</h3>${bars(S.lastFundReason, { max: 30 })}<p class="ev-take">Process is rarely visible at the moment of choice. That is the gap this product closes.</p><p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal"><h3>What makes a new fund house believable</h3><p class="ev-sub">Rated 4 or 5 out of 5. The classic proofs rate lowest.</p>${bars(S.believable)}<p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal"><h3>Tell me before, not after</h3><div class="split" role="img" aria-label="Note before investing ${t.before}%, note after a fall ${t.afterFall}%, neither ${t.neither}%"><span class="sp a draw-w" style="width:${t.before}%"><b>${t.before}%</b></span><span class="sp b draw-w" style="width:${t.afterFall}%"><b>${t.afterFall}%</b></span><span class="sp c draw-w" style="width:${t.neither}%"><b>${t.neither}%</b></span></div><ul class="splk"><li><i class="k a"></i>A note before investing</li><li><i class="k b"></i>A note after a fall</li><li><i class="k c"></i>Neither</li></ul><p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal"><h3>It works for beginners too</h3><p class="ev-sub">Effect of a visible process, in points.</p>${[...S.beginners.experience, ...S.beginners.literacy].map((b, i) => `<div class="bg ${i === 2 ? 'gap-top' : ''}"><div class="db-h"><span>${esc(b.label)}</span><b class="tnum">${sgnPts(b.points)}</b></div><div class="eb-track"><span class="eb-fill draw-w" style="width:${b.points / 15 * 100}%"></span></div></div>`).join('')}<p class="ev-take">The effect held for people who got few finance questions right.</p><p class="src-note">${esc(S.label)}</p></article>
      <article class="ev reveal wide honest"><h3>${icon('shield')} Honest card: what worries people about an AI helper</h3><ul class="worry">${S.aiWorries.map((w) => `<li><div class="wp"><b class="tnum">${w.pct}%</b><span>${esc(w.label)}</span></div><p>${icon('check')} ${esc(w.guardrail)}</p></li>`).join('')}</ul><p class="src-note">${esc(S.label)}</p></article></div></div></section>`;
  }

  // ---- distributor sheet ----
  const STATUS_LABEL = { on: 'On rule', near: 'Near edge', explained: 'Off rule, explained', off: 'Off rule' };
  function feedRows(D, month) { const rows = []; for (const r of D.receipts.filter((x) => !month || x.month === month)) for (const x of r.rules) rows.push({ month: r.month, rule: x.id, rule_name: x.title, rule_said: x.said, fund_did: x.did, gap: x.gapText, status: STATUS_LABEL[x.status], reason: x.reason || '', fund_return_pct: r.fundReturnPct, benchmark_return_pct: r.benchmarkReturnPct }); return rows; }
  function sheetHtml(D, month) {
    const r = D.receipts.find((x) => x.month === month) || latest(D), a = D.ledger.aggregate, gaps = r.rules.filter((x) => x.reason);
    return `<div class="sheet-paper print-area"><p class="eyebrow-s">Distributor sheet · Facts only</p><h3>${esc(D.fund.name)}</h3><p class="muted">${monthLabel(r.month)} · Fictional fund and data</p>
      <table class="stbl"><thead><tr><th>Rule</th><th>Said it would do</th><th>Did</th><th>Status</th></tr></thead><tbody>${r.rules.map((x) => `<tr><td data-h="Rule"><b>${x.id}</b> ${esc(x.title)}</td><td data-h="Said">${esc(x.said)}</td><td data-h="Did">${esc(x.did)}</td><td data-h="Status">${chip(x.status)}</td></tr>`).join('')}</tbody></table>
      <p class="sh-h">Gaps and reasons</p>${gaps.length ? gaps.map((g) => `<p><b>${g.id}.</b> ${esc(g.reason)}</p>`).join('') : '<p>No gaps this month.</p>'}
      <p><b>Fund return</b> ${sgn(r.fundReturnPct)} · Benchmark ${sgn(r.benchmarkReturnPct)}. Past figures, not a promise.</p><p><b>Ledger line.</b> Over the 12 months to November 2026 the fund returned ${sgn(a.fundReturnPct, 2)}. The average investor return was ${sgn(a.averageInvestorReturnPct, 2)} (based on ${a.n} fictional investors). Illustration of method.</p>
      <p class="small muted">Prepared by Operations. Signed by ${esc(D.fund.people.leadManager)} and ${esc(D.fund.people.complianceHead)}. Not investment advice.</p></div>`;
  }
  function sheetText(D, month) {
    const r = D.receipts.find((x) => x.month === month) || latest(D), a = D.ledger.aggregate, gaps = r.rules.filter((x) => x.reason);
    return [`${D.fund.name}: ${monthLabel(r.month)} (fictional fund, facts only)`, '', ...r.rules.map((x) => `${x.id} ${x.title} [${STATUS_LABEL[x.status]}]\n  Said: ${x.said}\n  Did: ${x.did}\n  Gap: ${x.gapText}`), '', gaps.length ? 'Gaps and reasons:\n' + gaps.map((g) => `- ${g.id}: ${g.reason}`).join('\n') : 'No gaps this month.', '',
      `Fund return ${sgn(r.fundReturnPct)}; benchmark ${sgn(r.benchmarkReturnPct)} (past figures, not a promise).`, `Over the 12 months to November 2026 the fund returned ${sgn(a.fundReturnPct, 2)}. The average investor return was ${sgn(a.averageInvestorReturnPct, 2)} (based on ${a.n} fictional investors). Illustration of method.`, '', 'Illustrative prototype. Fictional fund and data. Not investment advice.'].join('\n');
  }
  const jsonPreview = (D, month) => JSON.stringify({ fund: D.fund.name, rows: feedRows(D, month).slice(0, 2) }, null, 2) + '\n// ... 3 more rules for this month';

  return { esc, sgn, sgnPts, rs, icon, chip, count, rangeBar, receiptDoc, receiptRow, receiptPanel, timeline, fundHeader, rulebookPanel, rulesAsOf, ledgerState, ledgerControls, ledgerResult, ledgerPanel, fallPanel, stressInit, fundSection, evidence, feedRows, sheetHtml, sheetText, jsonPreview, latest, dayStr, dayNum, STATUS, VIEWS };
});
