/* HTML views. Pure functions: data in, HTML string out. Used by the server for the first paint
   and by the browser for live updates (calculators, charts), so the numbers can never differ. */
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
  const cr = (n) => 'Rs ' + Math.round(n).toLocaleString('en-IN') + ' cr';
  const mon3 = (m) => MONTHS[Number(m.slice(5)) - 1].slice(0, 3);
  const monYY = (m) => mon3(m) + ' ' + m.slice(2, 4);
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
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', star: '<path d="M12 4l2.4 5 5.4.7-4 3.8 1 5.4L12 16.2 7.2 18.9l1-5.4-4-3.8 5.4-.7z"/>', compare: '<path d="M8 4v16M16 4v16M4 8h8M12 16h8"/>', console: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M7 10l3 2.5L7 15M12 15h5"/>', flask: '<path d="M9 4h6M10 4v5l-5 9a2 2 0 001.8 3h10.4a2 2 0 001.8-3l-5-9V4"/><path d="M8 15h8"/>', fall: '<path d="M4 6l5 5 3-3 8 8"/><path d="M20 11v5h-5"/>', home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>', doc: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/>', sort: '<path d="M7 5v14M7 19l-3-3M7 19l3-3M17 19V5M17 5l-3 3M17 5l3 3"/>', filter: '<path d="M4 6h16M7 12h10M10 18h4"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n] || ''}</svg>`;
  const STATUS = { on: { label: 'On rule', icon: 'check' }, near: { label: 'Near edge', icon: 'alert' }, explained: { label: 'Off rule, explained', icon: 'info' }, off: { label: 'Off rule', icon: 'alert' } };
  const chip = (s, pulse) => `<span class="chip ${s}${pulse ? ' pulse' : ''}">${icon(STATUS[s].icon)}<span>${STATUS[s].label}</span></span>`;
  const count = (v, dec = 0, suffix = '', prefix = '') => `<span data-count="${v}" data-dec="${dec}" data-suffix="${esc(suffix)}" data-prefix="${esc(prefix)}">${prefix}${Number(v).toFixed(dec)}${suffix}</span>`;
  const latest = (D) => D.receipts[D.receipts.length - 1];
  const fname = (D) => `${D.fund.name} (illustrative)`;

  // ---- Process Score ring (transparency, not performance; never stars) ----
  function ring(score, o = {}) {
    const size = o.size || 84, r = 38, C = 2 * Math.PI * r, none = o.none;
    return `<div class="pring${none ? ' none' : ''}${o.big ? ' big' : ''}" role="img" aria-label="${none ? 'No process record' : `Process Score ${score} out of 100`}"><svg viewBox="0 0 96 96" width="${size}" height="${size}" aria-hidden="true"><circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--hair)" stroke-width="8"${none ? ' stroke-dasharray="3 6"' : ''}/>${none ? '' : `<circle class="ring" cx="48" cy="48" r="${r}" fill="none" stroke="var(--emerald)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(C * score / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 48 48)"/>`}</svg><span class="pring-n tnum">${none ? '\u2013' : score}</span></div>`;
  }
  const starsText = (n) => (n ? `${n} of 5` : 'No rating yet');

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
    const r = opts.receipt || D.receipts.find((x) => x.month === month) || latest(D), v = vizFor(D, r), P_ = D.fund.people;
    return `<article class="rdoc" aria-label="Receipt for ${monthLabel(r.month)}"><header class="rdoc-h"><div><p class="eyebrow-s">Process receipt</p><p class="rdoc-t">${monthLabel(r.month)}</p><p class="muted">${esc(fname(D))} · Issued ${r.issued}</p></div>
      <div class="rdoc-ret"><span class="muted small">Fund this month</span><b class="tnum">${sgn(r.fundReturnPct)}</b><span class="muted small tnum">Benchmark ${sgn(r.benchmarkReturnPct)}</span></div></header>
      <div class="rrows">${r.rules.map((x) => receiptRow(x, v[x.id], { pulse: opts.pulse, compact: opts.compact })).join('')}</div>
      <footer class="rdoc-f"><p><b>Prepared by Operations.</b> Signed by the fund manager, ${esc(P_.leadManager)}, and the compliance head, ${esc(P_.complianceHead)}.</p><p class="muted small">Past figures. Not a promise of future returns. A fund can follow its rules and still lose money.</p></footer></article>`;
  }
  // Month scrubber. Each dot is a link, so every month has its own address.
  function timeline(D, month, base) {
    return `<nav class="scrub" aria-label="Choose a month">${D.receipts.map((r) => { const s = M.monthStatus(r);
      return `<a class="dot s-${s}" href="${base}&amp;m=${r.month}#fund-body" data-soft="fund-body"${r.month === month ? ' aria-current="true"' : ''} aria-label="${mon3(r.month)} ${r.month.slice(0, 4)}: ${STATUS[s].label}"><span class="dot-pt"></span><span class="dot-m">${mon3(r.month)}</span></a>`; }).join('')}</nav>
      <p class="scrub-key" aria-hidden="true"><span><i class="k on"></i>On rule</span><span><i class="k near"></i>Near edge</span><span><i class="k explained"></i>Off rule, explained</span></p>`;
  }

  // ---- rulebook ----
  const dayNum = (d) => Math.round(new Date(d + 'T00:00:00Z').getTime() / 864e5);
  const dayStr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  function rulesAsOf(D, date) {
    const rb = D.rulebook;
    return rb.rules.map((r) => {
      const v = Rules.versionAt(r, date), ch = rb.changeLog.find((c) => c.rule === r.id && c.effective === v.from);
      return `<article class="rcard"><div class="rr-id"><span class="rid">${r.id}</span><h4>${esc(r.title)}</h4></div><p class="rcard-s">${esc(v.sentence)}</p>${rangeBar(Rules.band(r, v), { marker: false })}<p class="rcard-w"><b>Why it exists.</b> ${esc(r.why)}</p>${ch ? `<p class="small muted">Changed on ${ch.effective}. ${ch.published > date ? `Not yet public on this date. Published ${ch.published}.` : `Published ${ch.published}.`}</p>` : ''}</article>`;
    }).join('');
  }
  function triggerCard(D) {
    const rule = D.rulebook.rules.find((r) => r.kind === 'trailing'); if (!rule) return '';
    const p = Rules.versionAt(rule, '2026-11-30').params, t = Rules.trailing(D.returns, D.returns.length - 1, p.months), behind = -t.gapPoints;
    const st = behind > p.gapPoints ? 'off' : behind > p.gapPoints - p.nearMargin ? 'near' : 'on';
    return `<div class="card trig"><p class="eyebrow-s">Review trigger, today</p><p class="big-s">${t.gapPoints >= 0 ? `Ahead of its category average by ${f1(t.gapPoints)} points` : `Trailing its category average by ${f1(behind)} points`} over ${t.months} months</p><p class="muted">The review triggers at ${p.gapPoints} points behind. ${st === 'on' ? 'No review is triggered.' : st === 'near' ? 'The fund is close to the trigger.' : 'A public review is due.'} A trigger starts a public explanation. It is not a verdict on the fund.</p></div>`;
  }
  function rulebookPanel(D, date) {
    const rb = D.rulebook, lo = dayNum(D.fund.launched), hi = dayNum(rb.published);
    return `<div class="panel-head"><div><h3>${rb.annualNote ? 'Annual rule note' : 'The rules, as ranges'}</h3><p class="muted">Ranges say what the fund will not do. They do not give away how it picks stocks.${rb.annualNote ? ' This fund shares its rules once a year and publishes no monthly receipts.' : ''}</p></div></div>
    <div class="asof"><label for="asof">View rulebook as of <b id="asof-val" class="tnum">${date}</b></label><input id="asof" type="range" min="${lo}" max="${hi}" step="1" value="${dayNum(date)}"><div class="asof-cap"><span>${D.fund.launched}</span><span>${rb.published}</span></div></div>
    <div id="rules-asof" class="rcards" aria-live="polite">${rulesAsOf(D, date)}</div>${triggerCard(D)}
    <h3 class="mt">Every rule change is dated</h3><p class="muted">Changes are published ${rb.publishDelayDays} days after they take effect.</p>
    ${rb.changeLog.length ? `<ol class="vtl">${rb.changeLog.map((c) => `<li><span class="vtl-dot"></span><div><p class="eyebrow-s">${c.effective} · Rule ${c.rule}</p><p><b>${esc(c.old)}</b> ${icon('arrow', 'inl')} <b>${esc(c.new)}</b></p><p class="muted">${esc(c.reason)}</p><p class="small muted">Published ${c.published}, ${rb.publishDelayDays} days later.</p></div></li>`).join('')}</ol>` : `<p class="card quiet">${rb.annualNote ? 'No dated change log. Changes appear in the next annual note.' : 'No rule has been changed since launch.'}</p>`}`;
  }

  // ---- investor-return ledger (works for any fund: it uses that fund's own last 12 months) ----
  function ledgerState(D, preset) {
    const l = D.ledger, d = l ? l.defaults : { lumpSum: 100000, extraAmount: 100000, extraAtPeriod: 7 };
    if (preset === 'fund') return { preset, label: 'Month', returns: D.returns.slice(-12).map((r) => r.fund), lump: d.lumpSum, extra: d.extraAmount, at: d.extraAtPeriod, max: 500000, step: 10000 };
    return { preset: 'worked', label: 'Year', returns: [20, -10], lump: 100, extra: 100, at: 2, max: 300, step: 10 };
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
    const xl = series.map((_, i) => (n <= 12 && (i === 0 || i === n || n <= 6 || i % 3 === 0)) ? `<text x="${X(i)}" y="${H - 18}" text-anchor="middle" class="axl">${i === 0 ? 'Start' : S.label.slice(0, 1) + i}</text>` : '').join('');
    const scaleL = Math.min(-10, Math.floor(Math.min(c.fundPct, c.investorPct) / 5) * 5 - 5), scaleH = Math.max(20, Math.ceil(Math.max(c.fundPct, c.investorPct) / 5) * 5 + 5), sc = (v) => clamp((v - scaleL) / (scaleH - scaleL) * 100, 0, 100);
    const steps = []; let v = 0; S.returns.forEach((r, t) => { const before = v + flows[t]; v = before * (1 + r / 100); steps.push(`${S.label} ${t + 1}: ${flows[t] ? `add ${rs(flows[t])}, ` : ''}${rs(before)} × ${(1 + r / 100).toFixed(4)} = ${rs(v)}`); });
    return `<div class="ledger-nums"><div class="lnum"><p class="eyebrow-s">Fund return</p><p class="big tnum" data-live>${sgn(c.fundPct)}</p><p class="muted small">Time-weighted. Ignores when money moved.</p></div>
      <div class="lnum you"><p class="eyebrow-s">Your return</p><p class="big tnum" data-live>${sgn(c.investorPct)}</p><p class="muted small">Money-weighted. Counts when you added money.</p></div></div>
      <div class="gapviz" role="img" aria-label="The fund returned ${sgn(c.fundPct)}. Your return was ${sgn(c.investorPct)}. The gap is ${c.gapPoints.toFixed(1)} percentage points."><div class="gv-track"><span class="gv-zero" style="left:${sc(0)}%"></span><span class="gv-br" style="left:${sc(Math.min(c.fundPct, c.investorPct))}%;width:${Math.abs(sc(c.fundPct) - sc(c.investorPct))}%"><b>Gap ${c.gapPoints.toFixed(1)} points</b></span><span class="gv-dot fund" style="left:${sc(c.fundPct)}%"></span><span class="gv-dot you" style="left:${sc(c.investorPct)}%"></span></div><div class="gv-cap"><span><i class="k fund"></i>Fund ${sgn(c.fundPct)}</span><span><i class="k you"></i>You ${sgn(c.investorPct)}</span></div></div>
      <p class="ledger-line">You put in <b class="tnum">${rs(c.totalIn)}</b> and ended with <b class="tnum">${rs(c.endValue)}</b>.</p>
      <figure class="chartfig"><svg class="chart area draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fund unit value over ${n} ${S.label.toLowerCase()}s, starting at 100 and ending at ${series[n].toFixed(1)}. Markers show when you added money."><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2DD4A7" stop-opacity=".35"/><stop offset="1" stop-color="#2DD4A7" stop-opacity="0"/></linearGradient></defs>
      <line x1="${px}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="axis"/><path d="${area}" fill="url(#ag)" class="area-fill"/><path d="${line}" class="area-line" pathLength="1" fill="none"/>${marks}${xl}
      <text x="${X(n)}" y="${Y(series[n]) - 12}" text-anchor="end" class="endl">${series[n].toFixed(1)}</text></svg>
      <figcaption class="summary">Fund unit value, starting at 100. The fund ended at ${series[n].toFixed(1)}, a return of ${sgn(c.fundPct)}. Your own return was ${sgn(c.investorPct)}${S.extra > 0 ? ` because you added ${rs(S.extra)} at the start of ${S.label.toLowerCase()} ${S.at}, so a different amount of your money was in the fund when it moved` : ''}. Illustration of method.</figcaption></figure>
      <details class="math"><summary>Show the arithmetic</summary><p>${steps.join('<br>')}</p><p>Your return is the one steady rate per ${S.label.toLowerCase()} that turns what you put in, at the times you put it in, into ${rs(c.endValue)}. Over the whole period that is ${sgn(c.investorPct, 2)}.</p></details>`;
  }
  // The distribution of 40 fictional investors' returns, as bars around the fund's return.
  function distChart(D) {
    const l = D.ledger, vals = l.investors.map((x) => x.investorReturnPct), lo = Math.floor(Math.min(...vals) / 4) * 4, hi = Math.ceil(Math.max(...vals, l.aggregate.fundReturnPct) / 4) * 4, bins = [];
    for (let b = lo; b < hi; b += 4) bins.push({ b, n: vals.filter((v) => v >= b && v < b + 4).length });
    const mx = Math.max(...bins.map((x) => x.n)), W = 480, H = 220, px = 14, bw = (W - px * 2) / bins.length, fx = px + (l.aggregate.fundReturnPct - lo) / (hi - lo) * (W - px * 2);
    return `<figure class="chartfig"><svg class="chart dist" viewBox="0 0 ${W} ${H}" role="img" aria-label="How ${l.aggregate.n} fictional investors' returns spread. The fund returned ${sgn(l.aggregate.fundReturnPct)}."><line x1="${px}" x2="${W - px}" y1="${H - 34}" y2="${H - 34}" class="axis"/>${bins.map((x, i) => `<rect class="bar" x="${(px + i * bw + 3).toFixed(1)}" y="${(H - 34 - x.n / mx * 140).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${(x.n / mx * 140).toFixed(1)}" rx="4"/><text x="${(px + i * bw + bw / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" class="axl">${x.b}</text>`).join('')}<line x1="${fx.toFixed(1)}" x2="${fx.toFixed(1)}" y1="30" y2="${H - 34}" class="fundline"/><text x="${fx.toFixed(1)}" y="22" text-anchor="middle" class="endl">Fund ${sgn(l.aggregate.fundReturnPct)}</text></svg><figcaption class="summary">Each bar counts fictional investors whose own return fell in that 4-point band (labels show the lower edge, in %). Illustration of method.</figcaption></figure>`;
  }
  function ledgerPanel(D, S) {
    const l = D.ledger, a = l && l.aggregate, sc = (v) => clamp((v + 2) / 16 * 100, 0, 100);
    return `<div class="panel-head"><div><h3>The fund's return is not always your return</h3><p class="muted">Investors add and remove money at different times. A fall hurts more if you added money just before it. This shows both numbers side by side.</p></div><span class="badge">Illustration of method</span></div>
    <div class="ledger-grid"><div class="ledger-in card"><div class="seg" role="radiogroup" aria-label="Example"><label><input type="radio" name="preset" value="worked" checked><span>Show me: +20% then ${MINUS}10%</span></label><label><input type="radio" name="preset" value="fund"><span>This fund's last 12 months</span></label></div>
      <div id="ledger-ctl"><div class="slide"><label for="lump">Put in at the start <b id="lump-v" class="tnum">${rs(S.lump)}</b></label><input id="lump" type="range" min="0" max="${S.max}" step="${S.step}" value="${S.lump}"></div>
      <div class="slide"><label for="extra">Add later <b id="extra-v" class="tnum">${rs(S.extra)}</b></label><input id="extra" type="range" min="0" max="${S.max}" step="${S.step}" value="${S.extra}"></div>
      <fieldset class="timing"><legend>Add it at the start of</legend><div id="at" class="chips">${S.returns.map((_, i) => i ? `<button type="button" class="tchip" data-at="${i + 1}" aria-pressed="${S.at === i + 1}">${S.label.slice(0, 1)}${i + 1}</button>` : '').join('')}</div></fieldset>
      <details class="edit"><summary>Edit the fund returns</summary><div id="ledger-returns">${ledgerControls(D, S)}</div></details></div></div>
      <div id="ledger-out" class="ledger-out card" aria-live="polite">${ledgerResult(D, S)}</div></div>
    ${a ? `<div class="card agg"><div><p class="eyebrow-s">Across ${a.n} fictional investors · Illustration of method</p><h4>${a.gapPoints > 0 ? 'The average investor earned less than the fund.' : 'The average investor earned about what the fund did.'}</h4>
      <p class="muted">Over the 12 months to November 2026 the fund returned ${sgn(a.fundReturnPct, 2)}. The average investor return was ${sgn(a.averageInvestorReturnPct, 2)}, a gap of ${a.gapPoints.toFixed(2)} points, based on ${a.n} fictional investors. Sample size: ${a.n}. Some added money before the March fall and sold after it. Others saved a little each month.</p></div>
      <div class="gapviz" role="img" aria-label="Fund ${sgn(a.fundReturnPct)}. Average investor ${sgn(a.averageInvestorReturnPct)}."><div class="gv-track"><span class="gv-zero" style="left:${sc(0)}%"></span><span class="gv-br" style="left:${sc(Math.min(a.averageInvestorReturnPct, a.fundReturnPct))}%;width:${Math.abs(sc(a.fundReturnPct) - sc(a.averageInvestorReturnPct))}%"><b>${a.gapPoints.toFixed(1)} pts</b></span><span class="gv-dot fund" style="left:${sc(a.fundReturnPct)}%"></span><span class="gv-dot you" style="left:${sc(a.averageInvestorReturnPct)}%"></span></div><div class="gv-cap"><span><i class="k fund"></i>Fund ${sgn(a.fundReturnPct)}</span><span><i class="k you"></i>Average investor ${sgn(a.averageInvestorReturnPct)}</span></div></div>${distChart(D)}</div>`
      : `<div class="card quiet"><h4>No investor-return ledger yet</h4><p class="muted">${esc(D.fund.name)} does not publish what its investors actually earned. A ledger starts once a fund has run for a year and has enough investors to show. You can still try the method above with this fund's own monthly returns.</p></div>`}`;
  }

  // ---- fall note ----
  function fallWindow(D) {
    const s = M.unitSeries(D.returns.map((r) => r.fund)), lf = M.largestFall(s), n = s.length - 1;
    if (!(lf.depth < 0)) return null;
    const from = Math.max(0, lf.peak - 3), to = lf.recovery > 0 ? Math.min(n, lf.recovery + 3) : n;
    return { s, lf, from, to, n };
  }
  function fallChart(D) {
    const w = fallWindow(D); if (!w) return '';
    const { s: all, lf, from, to } = w, s = all.slice(from, to + 1), pk = lf.peak - from, low = lf.low - from, rec = lf.recovery > 0 ? lf.recovery - from : -1, n = s.length - 1;
    const months = D.returns.map((r) => r.month), W = 480, H = 300, px = 20, pr = 16, pt = 40, pb = 46;
    const lo = Math.min(...s) * 0.97, hi = Math.max(...s) * 1.03, X = (i) => px + (W - px - pr) * i / n, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const line = s.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const end = rec > 0 ? rec : n, seg = []; for (let i = pk; i <= end; i++) seg.push([X(i), Y(s[i])]);
    const shade = `M${X(pk)},${Y(s[pk])} ` + seg.slice(1).map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${X(end)},${Y(s[pk])} Z`;
    const step = Math.max(1, Math.ceil(n / 5)), lab = (i) => months[from + i - 1] ? monYY(months[from + i - 1]) : 'Start';
    const xl = s.map((_, i) => (i % step === 0 || i === n) ? `<text x="${X(i)}" y="${H - 18}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}" class="axl">${lab(i)}</text>` : '').join('');
    const depth = Math.abs(lf.depth), lowM = months[lf.low - 1];
    return `<figure class="chartfig"><svg class="chart fallc draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fund unit value around its largest fall. It fell ${depth.toFixed(1)}% to the end of ${monthLabel(lowM)}${rec > 0 ? ` and was back at its previous high by the end of ${monthLabel(months[lf.recovery - 1])}` : ' and has not yet got back to its previous high'}."><line x1="${px}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="axis"/>
      <line x1="${X(pk)}" x2="${X(end)}" y1="${Y(s[pk])}" y2="${Y(s[pk])}" class="peak"/><path d="${shade}" class="fall-fill"/><path d="${line}" class="area-line" pathLength="1" fill="none"/>
      <circle cx="${X(low)}" cy="${Y(s[low])}" r="6" class="low"/><text x="${X(low)}" y="${Y(s[low]) + 26}" text-anchor="middle" class="lowl">${MINUS}${depth.toFixed(1)}%</text>
      <text x="${X(pk)}" y="${Y(s[pk]) - 10}" text-anchor="middle" class="axl">High</text>${rec > 0 ? `<circle cx="${X(rec)}" cy="${Y(s[rec])}" r="5" class="rec"/><text x="${clamp(X(rec), 50, W - 50)}" y="${Y(s[rec]) - 12}" text-anchor="middle" class="reclbl">Back by ${mon3(months[lf.recovery - 1])}</text>` : ''}${xl}</svg>
      <figcaption class="summary">Fund unit value, rebased to 100 at launch. The shaded area is the fall and recovery: ${depth.toFixed(1)}% to the end of ${monthLabel(lowM)}${rec > 0 ? `, back at its earlier high by the end of ${monthLabel(months[lf.recovery - 1])}` : ', not yet back at its earlier high'}. Past figures only. Not a promise.</figcaption></figure>`;
  }
  const RULE_NOTE = { R1: 'Keeps shares between the floor and the ceiling of the range.', R2: 'Raises cash toward its target once most tracked stocks fall below their 200-day average.', R3: 'The cap on any single stock does not change in a fall.', R5: 'If the fund trails its category average by more than the trigger, it reviews its approach in public.' };
  function stressRows(D, m) {
    const st = D.fund.stress, rb = D.rulebook, rows = [];
    for (const rule of rb.rules.filter((r) => RULE_NOTE[r.id])) {
      const v = Rules.versionAt(rule, '2026-11-30'), hot = rule.id === 'R2' && m >= st.r2TriggerFallPct;
      rows.push(`<li class="${hot ? 'hot' : ''}" data-rule="${rule.id}"><span class="rid">${rule.id}</span><b class="s-nm">${esc(rule.title)}</b>${rule.id === 'R2' ? `<span class="s-flag" id="s-flag">${hot ? 'Responds' : 'Not yet'}</span>` : '<span></span>'}<p class="s-tx muted">${esc(rule.id === 'R2' ? v.range + '.' : RULE_NOTE[rule.id])}</p></li>`);
    }
    return rows.join('');
  }
  function stressInit(D, m = 20) {
    const st = D.fund.stress, r = M.stressRange(m, st), pos = (v) => clamp(v / 40 * 100, 0, 100);
    return `<div class="stress" data-stress='${esc(JSON.stringify(st))}'><label for="stress">If the market fell by <b class="tnum" id="s-m">${m}%</b></label><input type="range" id="stress" min="5" max="40" step="1" value="${m}">
      <div class="s-out"><div><p class="eyebrow-s">The fund's fall would be roughly</p><p class="big tnum" id="s-range">${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%</p></div>
      <div class="s-axis" role="img" aria-label="Illustrative range of the fund's fall" id="s-axis"><div class="s-track"><span class="s-band" id="s-band" style="left:${pos(r.low)}%;width:${pos(r.high) - pos(r.low)}%"></span><span class="s-mk" id="s-mk" style="left:${pos(m)}%"></span></div><div class="s-ticks"><span>0%</span><span>10%</span><span>20%</span><span>30%</span><span>40%</span></div></div></div>
      <ul class="s-rules" id="s-rules">${stressRows(D, m)}</ul>
      <p class="summary" id="s-sum">${stressSum(st, m, r)}</p></div>`;
  }
  const stressSum = (st, m, r) => `How this is worked out: the fund holds between ${st.equityLow}% and ${st.equityHigh}% in shares (rule R1) and moves about ${st.beta} times as much as the market. If the market falls ${m}%, the fund falls about ${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%.${m >= st.r2TriggerFallPct ? ` Rule R2 would be raising cash toward ${st.cashTarget}%, which trims the top of the range.` : ''} Other holdings are assumed flat. Illustration from rules, not a forecast. ${esc(st.basis)}`;
  const fallStats = (D) => { const f = D.fund.largestFall, s = M.unitSeries(D.returns.map((r) => r.fund)), lf = M.largestFall(s), has = f.depthPct > 0;
    return `<div class="fall-stats"><div class="stat"><p class="eyebrow-s">Largest fall so far</p><p class="big tnum">${has ? `${MINUS}${count(f.depthPct, 1, '%')}` : 'None yet'}</p><p class="muted small">${has ? `${f.peakMonthEnd ? 'from the end of ' + monthLabel(f.peakMonthEnd) : 'from launch'} to the end of ${monthLabel(f.lowMonthEnd)}` : 'No fall from a month-end high so far'}</p></div>
    <div class="stat"><p class="eyebrow-s">Recovery</p><p class="big">${!has ? 'Not needed' : f.recoveredMonthEnd ? 'Recovered' : 'Not yet'}</p><p class="muted small">${!has ? 'That does not mean it cannot fall.' : f.recoveredMonthEnd ? `Back at its earlier high by the end of ${monthLabel(f.recoveredMonthEnd)}` : 'Still below its earlier high'}</p></div>
    <div class="stat"><p class="eyebrow-s">What the rules do in a fall</p><p class="big sm">${D.fund.stress ? `Raise cash toward ${D.fund.stress.cashTarget}%` : D.rulebook ? 'See the rulebook' : 'No published rules'}</p><p class="muted small">${D.rulebook ? 'The cap on any single stock stays the same.' : 'This fund publishes no rules to apply in a fall.'}</p></div></div>`; };
  function fallPanel(D) {
    return `<div class="panel-head"><div><h3>Read this before you invest</h3><p class="muted">Funds fall. Here is what happened last time, and what the rules would do next time.</p></div></div>
    ${fallStats(D)}${fallChart(D)}
    ${D.fund.stress ? `<div class="card mt"><h4>What if the market fell by...</h4><p class="notice">Illustration from rules, not a forecast. Real falls can differ.</p>${stressInit(D)}</div>` : `<div class="card quiet mt"><h4>No rules to apply</h4><p class="muted">${D.rulebook ? 'This fund has no equity range, so a market fall does not pass through to it in the same way.' : 'This fund publishes no rulebook, so there is nothing to apply to a market fall. The chart above shows what actually happened.'}</p></div>`}
    <div class="card warnbox"><h4>${icon('alert')} Who should not use this fund</h4><ul>${D.fund.whoShouldNotUse.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }

  // ---- NAV chart (fund against its benchmark, both rebased to 100 at the start of the range) ----
  const RANGES = [['1M', 1], ['6M', 6], ['1Y', 12], ['3Y', 36], ['MAX', 0]];
  function navChart(D, range) {
    const n = D.returns.length, k = (RANGES.find((r) => r[0] === range) || RANGES[2])[1], len = k === 0 || k >= n ? n : k, rows = D.returns.slice(n - len);
    const f = M.unitSeries(rows.map((r) => r.fund)), b = M.unitSeries(rows.map((r) => r.bench)), W = 640, H = 300, px = 44, pr = 16, pt = 18, pb = 40, N = f.length - 1;
    const all = f.concat(b), lo = Math.floor(Math.min(...all) / 5) * 5 - (Math.min(...all) % 5 === 0 ? 5 : 0), hi = Math.ceil(Math.max(...all) / 5) * 5, X = (i) => px + (W - px - pr) * i / N, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const path = (s) => s.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const ticks = [0, 1, 2, 3].map((i) => lo + (hi - lo) * i / 3);
    const months = rows.map((r) => r.month), step = Math.max(1, Math.ceil(N / 5));
    const xl = f.map((_, i) => (i % step === 0 || i === N) ? `<text x="${X(i).toFixed(1)}" y="${H - 14}" text-anchor="${i === 0 ? 'start' : i === N ? 'end' : 'middle'}" class="axl">${i === 0 ? (len === n ? 'Launch' : monYY(D.returns[n - len - 1] ? D.returns[n - len - 1].month : months[0])) : (N > 36 ? months[i - 1].slice(0, 4) : monYY(months[i - 1]))}</text>` : '').join('');
    return `<svg class="chart nav draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(D.fund.name)} against its benchmark over ${range === 'MAX' ? 'its whole history' : range}, both rebased to 100. The fund ended at ${f[N].toFixed(1)} and the benchmark at ${b[N].toFixed(1)}.">
      ${ticks.map((t) => `<line x1="${px}" x2="${W - pr}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="grid"/><text x="${px - 8}" y="${(Y(t) + 4).toFixed(1)}" text-anchor="end" class="axl">${Math.round(t)}</text>`).join('')}
      <path d="${path(b)}" class="bench-line" pathLength="1" fill="none"/><path d="${path(f)}" class="area-line" pathLength="1" fill="none"/>${xl}
      <circle cx="${X(N)}" cy="${Y(f[N]).toFixed(1)}" r="4.5" class="end-dot"/></svg>`;
  }
  const navLegend = (D, range) => { const n = D.returns.length, k = (RANGES.find((r) => r[0] === range) || RANGES[2])[1], len = k === 0 || k >= n ? n : k, rows = D.returns.slice(n - len); return `<span><i class="k fund"></i>${esc(D.fund.name)} ${sgn(M.cum(rows.map((r) => r.fund), rows.length))}</span><span><i class="k bm"></i>Benchmark ${sgn(M.cum(rows.map((r) => r.bench), rows.length))}</span>`; };
  function returnsTable(D) {
    const f = D.returns.map((r) => r.fund), b = D.returns.map((r) => r.bench), c = D.returns.map((r) => r.cat), n = f.length;
    const rows = [['1 month', 1, false], ['6 months', 6, false], ['1 year', 12, false], ['3 years, a year', 36, true], ['5 years, a year', 60, true], ['Since launch', n, n > 12]];
    const cell = (a, k, p) => { if (n < k) return '<td class="na">Not yet</td>'; const v = p ? M.cagr(a.slice(-k), k / 12) : M.cum(a, k); return `<td class="tnum">${sgn(v)}</td>`; };
    return `<table class="rtbl"><thead><tr><th scope="col">Period</th><th scope="col">Fund</th><th scope="col">Category average</th><th scope="col">Benchmark</th></tr></thead><tbody>${rows.map(([l, k, p]) => `<tr><th scope="row">${l}</th>${cell(f, k, p)}${cell(c, k, p)}${cell(b, k, p)}</tr>`).join('')}</tbody></table>`;
  }
  function holdingsBlock(D) {
    const h = D.holdings, mx = Math.max(...h.top10.map((x) => x.weight));
    return `<div class="hold-grid"><div><h4>Top 10 holdings</h4><ol class="hold">${h.top10.map((x) => `<li><span class="h-n">${esc(x.name)}<small>${esc(x.sector)}</small></span><span class="h-bar"><i style="width:${x.weight / mx * 100}%"></i></span><b class="tnum">${x.weight.toFixed(1)}%</b></li>`).join('')}</ol><p class="small muted">As of ${h.asOf}. Fictional holdings.</p></div>
    <div><h4>Sector split</h4><ul class="sectors">${h.sectors.map((x) => `<li><span>${esc(x.sector)}</span><span class="h-bar s"><i style="width:${x.weight}%"></i></span><b class="tnum">${x.weight.toFixed(1)}%</b></li>`).join('')}</ul></div></div>`;
  }
  // The eight Process Score components, each one opens to show how its points were counted.
  function scorePanel(ps) {
    return `<div class="card scorecard" id="score"><div class="sc-h">${ring(ps.total, { big: true, size: 112, none: ps.none })}<div><p class="eyebrow-s">How is this calculated?</p><h3>Process Score: ${ps.none ? 'no process record' : ps.total + ' out of 100'}</h3><p class="muted">The score measures how open a fund is and whether it follows its own rules. It does not measure performance, and it is not a rating. A fund can follow every rule and still lose money.</p></div></div>
      <ul class="sc-parts">${ps.parts.map((p) => `<li><details><summary><span class="sc-l">${esc(p.label)}</span><span class="sc-b"><i style="width:${p.points / p.max * 100}%"></i></span><b class="tnum">${p.points % 1 ? p.points.toFixed(1) : p.points}<small>/${p.max}</small></b></summary><p class="muted">${esc(p.detail)}</p></details></li>`).join('')}</ul></div>`;
  }

  return { esc, sgn, sgnPts, rs, cr, icon, chip, count, ring, starsText, rangeBar, receiptRow, receiptDoc, timeline, rulesAsOf, rulebookPanel, triggerCard, ledgerState, ledgerControls, ledgerResult, ledgerPanel, distChart, fallChart, fallPanel, fallStats, stressInit, stressRows, stressSum, navChart, navLegend, returnsTable, holdingsBlock, scorePanel, RANGES, STATUS, latest, dayStr, dayNum, mon3, monYY, fname };
});
