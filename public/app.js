(() => {
'use strict';
const { MONTHS, f1, monthLabel } = window.Rules;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sgn = (n, d = 1) => (n >= 0 ? '+' : '\u2212') + Math.abs(n).toFixed(d) + '%';
const rs = (n) => 'Rs ' + Math.round(n).toLocaleString('en-IN');
const STATUS = { on: ['On rule', 'on'], near: ['Near edge', 'near'], explained: ['Off rule, explained', 'explained'], off: ['Off rule', 'off'] };
const chip = (s) => `<span class="chip ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
const TABS = [['home', 'Home'], ['rulebook', 'Rulebook'], ['receipt', 'Monthly receipt'], ['ledger', 'Investor return'], ['fall', 'Before you invest'], ['ask', 'Ask the record']];
let DATA, CONFIG, current = 'home';

// ---------- tabs and routing ----------
function buildTabs() {
  $('#tabs').innerHTML = TABS.map(([id, label]) => `<button class="tab" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="false" tabindex="-1" data-id="${id}">${label}</button>`).join('');
  const tabs = [...document.querySelectorAll('.tab')];
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) go(b.dataset.id, true); });
  $('#tabs').addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length; else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
    if (n !== null) { e.preventDefault(); tabs[n].focus(); go(tabs[n].dataset.id, false); }
  });
}
function go(id, focusPanel) {
  if (!TABS.some((t) => t[0] === id)) id = 'home';
  current = id;
  TABS.forEach(([t]) => {
    const sel = t === id, b = $('#tab-' + t);
    b.setAttribute('aria-selected', sel); b.tabIndex = sel ? 0 : -1; $('#panel-' + t).hidden = !sel;
  });
  if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  document.title = TABS.find((t) => t[0] === id)[1] + ' · Process Receipts (illustrative)';
  if (focusPanel) { window.scrollTo({ top: 0 }); }
}
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go, true); } });
window.addEventListener('hashchange', () => go(location.hash.slice(1), false));

// ---------- helpers ----------
const latest = () => DATA.receipts[DATA.receipts.length - 1];
const counts = (r) => { const c = { on: 0, near: 0, explained: 0, off: 0 }; r.rules.forEach((x) => c[x.status]++); return c; };
const bars = (items) => `<ul class="bars">${items.map(([label, val, text]) => `<li><span>${label}</span><span><span class="bar" aria-hidden="true"><i style="width:${val}%"></i></span><b>${text}</b></span></li>`).join('')}</ul>`;
function chartBars(title, desc, items, unit = '%') { // simple vertical bars with direct labels, for two or three values
  const W = 600, H = 240, pad = 20, max = Math.max(...items.map((i) => Math.abs(i.v)), 1) * 1.25, zero = H - 50, scale = (zero - 30) / max, bw = 120;
  const gap = (W - pad * 2 - bw * items.length) / (items.length + 1);
  const g = items.map((it, i) => {
    const x = pad + gap * (i + 1) + bw * i, h = Math.abs(it.v) * scale, y = it.v >= 0 ? zero - h : zero;
    return `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, 1)}" fill="${it.color}" rx="3"/><text x="${x + bw / 2}" y="${it.v >= 0 ? y - 8 : y + h + 18}" text-anchor="middle" font-size="18" font-weight="700">${sgn(it.v)}</text><text x="${x + bw / 2}" y="${H - 14}" text-anchor="middle" font-size="17">${esc(it.label)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title + '. ' + desc)}"><line x1="${pad}" x2="${W - pad}" y1="${zero}" y2="${zero}" stroke="#8a979e"/>${g}</svg>`;
}

// ---------- HOME ----------
function renderHome() {
  const l = latest(), c = counts(l);
  $('#panel-home').innerHTML = `
  <h1>Don't trust us. Check us.</h1>
  <p class="lede">A new fund has no long record. So every month this fund publishes a receipt that shows what its own rules said, what it did, and why, in a record anyone can check.</p>
  <div class="grid cards3" style="margin:24px 0">
    <a class="card linkcard" href="#rulebook" data-go="rulebook"><h3>Rulebook</h3><p>Five rules, written as ranges. Every change is dated and published.</p><span class="small muted">Read the rules</span></a>
    <a class="card linkcard" href="#receipt" data-go="receipt"><h3>This month's receipt</h3><p>${monthLabel(l.month)}: ${c.on} on rule, ${c.near} near the edge, ${c.explained} off rule and explained.</p><span class="small muted">Open the receipt</span></a>
    <a class="card linkcard" href="#ask" data-go="ask"><h3>Ask the record</h3><p>An assistant that answers only from the fund's published documents, and shows where each answer came from.</p><span class="small muted">Ask a question</span></a>
  </div>
  <details class="card" id="evidence"><summary>Why this exists <span class="badge">Primary survey, n = 101</span></summary>
    <p class="muted">We asked 101 people what makes them trust a new fund. These are the results that shaped this prototype.</p>
    <h3>What changed people's choice</h3>
    ${bars([['A visible rule-based process, versus no process details', 12 * 4, '+12 points'], ['A visible rule-based process, versus active trading', 8 * 4, '+8 points'], ['A 4-star rating', 6 * 4, '+6 points']])}
    <p class="small muted">The figures show the rise in the share of people picking a fund. Cost, a higher past return, fund size and a friend's recommendation showed no measurable effect on choice.</p>
    <h3>Most convincing for a new fund house</h3>
    ${bars([['A monthly note on what the rules said, what the fund did and why', 27, '27%'], ['A public review date', 14, '13 to 14%'], ['Managers investing their own money', 14, '13 to 14%'], ['An investor-return figure', 14, '13 to 14%'], ['A three-year record', 2, '2%']])}
    <h3>Rated 4 or 5 out of 5</h3>
    ${bars([['Managers investing their own money', 87, '87%'], ['An independent check', 85, '85%'], ['A rulebook', 79, '79%'], ['A monthly note', 79, '79%'], ['An AI tool', 47, '47%']])}
    <h3>When to explain a possible fall</h3>
    ${bars([['Prefer a note before investing', 53, '53%'], ['Prefer a note after', 29, '29%']])}
    <h3>Worries about an AI tool</h3>
    ${bars([['Wrong answers', 26, '26%'], ['Being used to sell', 22, '22%'], ['Not knowing who is responsible', 21, '21%'], ['Replacing a trusted human', 18, '18%']])}
    <p><strong>Only 7%</strong> said they chose their last fund because they understood its approach. So this prototype puts the process in front of people at the moment of choice.</p>
  </details>`;
}

// ---------- RULEBOOK ----------
function renderRulebook() {
  const rb = DATA.rulebook, min = DATA.fund.launched, max = rb.published;
  $('#panel-rulebook').innerHTML = `
  <h1>Rulebook</h1>
  <p class="lede">Five rules. Each is a range, not an exact formula. Pick a date to see the rules as they stood then.</p>
  <div class="card"><label for="asof">View rulebook as of</label><input type="date" id="asof" min="${min}" max="${max}" value="${max}" style="max-width:240px"><p class="small muted" style="margin:8px 0 0">The fund started on ${min}.</p></div>
  <div id="rules"></div>
  <h2>Change log</h2>
  <p>Each change is listed with its old and new range and the reason. Changes are published ${rb.publishDelayDays} days after they take effect.</p>
  <div class="card"><table class="stack"><thead><tr><th>Rule</th><th>Takes effect</th><th>Old range</th><th>New range</th><th>Reason</th><th>Published</th></tr></thead><tbody>
  ${rb.changeLog.map((c) => `<tr><td data-h="Rule"><strong>${c.rule}</strong></td><td data-h="Takes effect">${c.effective}</td><td data-h="Old range">${esc(c.old)}</td><td data-h="New range">${esc(c.new)}</td><td data-h="Reason">${esc(c.reason)}</td><td data-h="Published">${c.published} (${rb.publishDelayDays}-day delay)</td></tr>`).join('')}
  </tbody></table></div>`;
  const draw = () => {
    let d = $('#asof').value || max; if (d < min) d = min; if (d > max) d = max;
    $('#rules').innerHTML = `<div class="card">${rb.rules.map((r) => {
      const v = window.Rules.versionAt(r, d), ch = rb.changeLog.find((c) => c.rule === r.id && c.effective <= d && c.effective === v.from);
      const note = ch ? `<p class="small muted">Changed on ${ch.effective}. ${ch.published > d ? `Not yet public on this date: published ${ch.published}.` : `Published ${ch.published}.`}</p>` : '';
      return `<div class="rule"><h3><span class="rid">${r.id}</span>${esc(r.title)}</h3><p style="font-size:1.1rem;margin-bottom:8px">${esc(v.sentence)}</p><dl class="kv"><div><dt>Allowed range</dt><dd>${esc(v.range)}</dd></div><div><dt>Why this rule exists</dt><dd>${esc(r.why)}</dd></div></dl>${note}</div>`;
    }).join('')}</div>`;
  };
  $('#asof').addEventListener('input', draw); draw();
}

// ---------- RECEIPT ----------
let receiptMonth;
function renderReceipt() {
  receiptMonth = receiptMonth || latest().month;
  const opts = DATA.receipts.map((r) => `<option value="${r.month}">${monthLabel(r.month)}</option>`).join('');
  $('#panel-receipt').innerHTML = `
  <h1>Monthly receipt</h1>
  <p class="lede">For each rule: what it said, what the fund did, the gap, and the reason if there was one.</p>
  <div class="card no-print"><div class="row"><div><label for="rmonth">Month</label><select id="rmonth">${opts}</select></div><div><button class="btn ghost" id="rprint" type="button">Download as PDF</button></div></div><p class="small muted" style="margin:8px 0 0">Choose "Save as PDF" in the print window.</p></div>
  <article id="receipt" class="card" aria-live="polite"></article>`;
  $('#rmonth').value = receiptMonth;
  $('#rmonth').addEventListener('change', (e) => { receiptMonth = e.target.value; drawReceipt(); });
  $('#rprint').addEventListener('click', () => window.print());
  drawReceipt();
}
function drawReceipt() {
  const r = DATA.receipts.find((x) => x.month === receiptMonth), c = counts(r), P = DATA.fund.people;
  $('#receipt').innerHTML = `
  <h2>Receipt for ${monthLabel(r.month)}</h2>
  <p class="muted">${esc(DATA.fund.name)}. Issued ${r.issued}.</p>
  <p>${chip('on')} ${c.on} &nbsp; ${chip('near')} ${c.near} &nbsp; ${chip('explained')} ${c.explained}</p>
  ${r.rules.map((x) => `<div class="rule"><h3><span class="rid">${x.id}</span>${esc(x.title)} ${chip(x.status)}</h3>
    <dl class="kv"><div><dt>What the rule said</dt><dd>${esc(x.said)}</dd></div><div><dt>What the fund did</dt><dd>${esc(x.did)}</dd></div><div><dt>Gap</dt><dd>${esc(x.gapText)}</dd></div>${x.reason ? `<div><dt>Reason</dt><dd>${esc(x.reason)}</dd></div>` : ''}</dl></div>`).join('')}
  <p class="small muted" style="margin-top:12px">Fund return this month: <strong>${sgn(r.fundReturnPct)}</strong>. Benchmark: ${sgn(r.benchmarkReturnPct)}. Past figures. Not a promise.</p>
  <div class="signoff"><p style="margin:0">Prepared by Operations. Signed by the fund manager (${esc(P.leadManager)}) and compliance head (${esc(P.complianceHead)}).</p></div>`;
}

// ---------- LEDGER ----------
const L = { preset: 'worked', returns: [20, -10], lump: 100, extra: 100, at: 2, label: 'Year' };
function setPreset(p) {
  const d = DATA.ledger;
  if (p === 'worked') Object.assign(L, { preset: p, returns: d.workedExample.returnsPct.slice(), lump: d.workedExample.flows[0], extra: d.workedExample.flows[1], at: 2, label: 'Year' });
  else Object.assign(L, { preset: p, returns: DATA.returns.slice(-12).map((r) => r.fund), lump: d.defaults.lumpSum, extra: d.defaults.extraAmount, at: d.defaults.extraAtPeriod, label: 'Month' });
}
function renderLedger() {
  setPreset('worked');
  const agg = DATA.ledger.aggregate;
  $('#panel-ledger').innerHTML = `
  <h1>Investor-return ledger</h1>
  <p class="lede">A fund's return is not always what its investors earned. Investors add and remove money at different times, so a fall hurts more if they added money just before it. This page shows both numbers side by side.</p>
  <p><span class="badge">Illustration of method</span></p>
  <div class="card"><fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:650;margin-bottom:6px">Start from</legend>
    <div class="seg" role="radiogroup" aria-label="Start from"><label><input type="radio" name="preset" value="worked" checked><span>Worked example (2 years)</span></label><label><input type="radio" name="preset" value="meridian"><span>Fund's last 12 months</span></label></div></fieldset></div>
  <div class="card"><h2>1. Fund returns (you can edit them)</h2><div class="inputs" id="lreturns"></div>
    <h2 style="margin-top:20px">2. Your money</h2>
    <div class="row"><div><label for="lump">Put in at the start (Rs)</label><input id="lump" type="number" min="0" step="any" inputmode="decimal"></div>
    <div><label for="extra">Add later (Rs, optional)</label><input id="extra" type="number" min="0" step="any" inputmode="decimal"></div>
    <div><label for="at">Add it at the start of</label><select id="at"></select></div></div></div>
  <div class="card" aria-live="polite"><h2>Result</h2><div class="stats" id="lstats"></div><p id="lline"></p><div id="lchart"></div><p class="summary" id="lsummary"></p>
    <details><summary>Show the arithmetic</summary><div id="lmath" class="small"></div></details></div>
  <div class="card"><h2>Across ${agg.n} fictional investors</h2><p><span class="badge">Illustration of method</span></p>
    ${chartBars('Fund return and average investor return', `The fund returned ${sgn(agg.fundReturnPct)}. The average investor earned ${sgn(agg.averageInvestorReturnPct)}.`, [{ label: 'Fund (time-weighted)', v: agg.fundReturnPct, color: '#0f5c6e' }, { label: 'Average investor', v: agg.averageInvestorReturnPct, color: '#7a8b94' }])}
    <p class="summary">Over the 12 months to November 2026 the fund returned ${sgn(agg.fundReturnPct, 2)}. The average investor return was ${sgn(agg.averageInvestorReturnPct, 2)}, a gap of ${agg.gapPoints.toFixed(2)} points, based on ${agg.n} fictional investors. Some added money before the March fall and sold after it. Others saved a little each month. These people and numbers are made up to show the method.</p></div>`;
  document.querySelectorAll('input[name=preset]').forEach((el) => el.addEventListener('change', () => { setPreset(el.value); syncLedgerInputs(); drawLedger(); }));
  ['lump', 'extra'].forEach((id) => $('#' + id).addEventListener('input', (e) => { L[id] = Math.max(0, parseFloat(e.target.value) || 0); drawLedger(); }));
  $('#at').addEventListener('change', (e) => { L.at = Number(e.target.value); drawLedger(); });
  syncLedgerInputs(); drawLedger();
}
function syncLedgerInputs() {
  $('#lreturns').innerHTML = L.returns.map((r, i) => `<div><label for="lr${i}">${L.label} ${i + 1} (%)</label><input id="lr${i}" type="number" step="0.1" min="-99" value="${r}" inputmode="decimal" data-i="${i}"></div>`).join('');
  $('#lreturns').oninput = (e) => { const i = e.target.dataset.i; if (i === undefined) return; const v = parseFloat(e.target.value); L.returns[i] = isNaN(v) ? 0 : Math.max(-99, v); drawLedger(); };
  $('#lump').value = L.lump; $('#extra').value = L.extra;
  $('#at').innerHTML = L.returns.map((_, i) => i === 0 ? '' : `<option value="${i + 1}">${L.label} ${i + 1}</option>`).join('');
  $('#at').value = String(L.at);
}
function drawLedger() {
  const n = L.returns.length, flows = Array(n).fill(0);
  flows[0] = L.lump; flows[L.at - 1] += L.extra;
  const c = window.Ledger.compare(L.returns, flows);
  if (c.investorPct === null) { $('#lstats').innerHTML = '<p>Put some money in to see the result.</p>'; $('#lline').textContent = ''; $('#lchart').innerHTML = ''; $('#lsummary').textContent = ''; return; }
  $('#lstats').innerHTML = `<div class="stat"><div class="small muted">Fund return (time-weighted)</div><div class="big accent">${sgn(c.fundPct)}</div></div>
    <div class="stat"><div class="small muted">Investor return (money-weighted)</div><div class="big">${sgn(c.investorPct)}</div></div>
    <div class="stat"><div class="small muted">Gap</div><div class="big">${c.gapPoints.toFixed(1)} points</div></div>`;
  $('#lline').innerHTML = `You put in <strong>${rs(c.totalIn)}</strong> and ended with <strong>${rs(c.endValue)}</strong>.`;
  // chart: account value vs money put in
  const W = 600, H = 280, px = 30, top = 24, bot = 40, vals = c.values, put = c.putIn;
  const maxY = Math.max(...vals, ...put, 1) * 1.15, X = (i) => px + (W - px - 190) * (n === 1 ? 0 : i / (n - 1)), Y = (v) => H - bot - (H - bot - top) * v / maxY;
  const path = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const step = put.map((v, i) => `${i ? `L${X(i).toFixed(1)},${Y(put[i - 1]).toFixed(1)} ` : 'M'}${i ? '' : ''}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const lastI = n - 1, labelGap = Math.abs(Y(vals[lastI]) - Y(put[lastI])) < 18;
  $('#lchart').innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart of your account value and the money you put in, over ${n} ${L.label.toLowerCase()}s"><line x1="${px}" x2="${W - 190}" y1="${H - bot}" y2="${H - bot}" stroke="#8a979e"/>
    <path d="${step}" fill="none" stroke="#7a8b94" stroke-width="3" stroke-dasharray="6 4"/><path d="${path(vals)}" fill="none" stroke="#0f5c6e" stroke-width="3"/>
    ${vals.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="#0f5c6e"/>`).join('')}
    <text x="${W - 180}" y="${Y(vals[lastI]) + (labelGap && vals[lastI] < put[lastI] ? 20 : 5)}" font-size="19" font-weight="700" fill="#0f5c6e">Account ${rs(vals[lastI])}</text>
    <text x="${W - 180}" y="${Y(put[lastI]) + (labelGap && vals[lastI] >= put[lastI] ? 20 : -3)}" font-size="19">Put in ${rs(put[lastI])}</text>
    <text x="${px}" y="${H - 12}" font-size="17">${L.label} 1</text><text x="${W - 190}" y="${H - 12}" font-size="17" text-anchor="end">${L.label} ${n}</text></svg>`;
  $('#lsummary').textContent = `The solid line is the value of the account. The dashed line is the money put in. At the end the account is worth ${rs(c.endValue)} against ${rs(c.totalIn)} put in. The fund itself returned ${sgn(c.fundPct)} over the same period, but this investor's return was ${sgn(c.investorPct)}, because more money was in the fund when it fell.`;
  let v = 0; const steps = [];
  L.returns.forEach((r, t) => { const add = flows[t]; const before = v + add; v = before * (1 + r / 100); steps.push(`${L.label} ${t + 1}: ${add ? `add ${rs(add)}, ` : ''}${rs(before)} × ${(1 + r / 100).toFixed(4)} = ${rs(v)}`); });
  $('#lmath').innerHTML = `<p><strong>Fund return</strong> = chain the returns: ${L.returns.map((r) => `(1 ${r < 0 ? '−' : '+'} ${Math.abs(r / 100).toFixed(3)})`).join(' × ')} − 1 = ${sgn(c.fundPct, 2)}.</p><p><strong>Account</strong>:<br>${steps.join('<br>')}</p><p><strong>Investor return</strong> = the one steady rate per ${L.label.toLowerCase()} that turns what was put in, at the times it was put in, into ${rs(c.endValue)}. Over the whole period that is ${sgn(c.investorPct, 2)}.</p>`;
}

// ---------- BEFORE YOU INVEST ----------
function renderFall() {
  const f = DATA.fund, fall = f.largestFall, st = f.stress;
  const ret = DATA.returns.slice(-12);
  const W = 600, H = 250, base = 120, sc = 8;
  const bw = (W - 40) / ret.length;
  const mb = ret.map((r, i) => { const x = 20 + i * bw, h = Math.abs(r.fund) * sc, y = r.fund >= 0 ? base - h : base; return `<rect x="${x + 4}" y="${y}" width="${bw - 8}" height="${Math.max(h, 1)}" fill="${r.month === fall.lowMonthEnd ? '#17262e' : '#0f5c6e'}"/><text x="${x + bw / 2}" y="${H - 6}" font-size="13" text-anchor="middle">${MONTHS[Number(r.month.slice(5)) - 1].slice(0, 3)}</text>${r.month === fall.lowMonthEnd ? `<text x="${x + bw / 2}" y="${y + h + 16}" font-size="14" font-weight="700" text-anchor="middle">${sgn(r.fund)}</text>` : ''}`; }).join('');
  $('#panel-fall').innerHTML = `
  <h1>Before you invest: the fall note</h1>
  <p class="lede">Funds fall. Read what happened last time and what the rules would do next time, before you decide anything.</p>
  <div class="card"><h2>The largest fall so far</h2>
    <div class="stats"><div class="stat"><div class="small muted">Largest fall</div><div class="big">${fall.depthPct}%</div><div class="small">over four weeks, to the end of March 2026</div></div>
    <div class="stat"><div class="small muted">Recovery</div><div class="big accent">Recovered</div><div class="small">Back to its pre-fall level by the end of ${monthLabel(fall.recoveredMonthEnd)}</div></div>
    <div class="stat"><div class="small muted">What the rules do in a fall</div><div class="big" style="font-size:1.25rem">Raise cash toward 10%</div><div class="small">The cap on any single stock stays the same.</div></div></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly fund returns for the last 12 months. The largest fall was ${sgn(-fall.depthPct)} in March 2026."><line x1="20" x2="${W - 20}" y1="${base}" y2="${base}" stroke="#8a979e"/>${mb}</svg>
    <p class="summary">Past monthly fund returns, December 2025 to November 2026. Only one month fell by more than 2%: March 2026, at ${sgn(-fall.depthPct)}. Past figures only. They are not a promise.</p>
    <p>In March the rules asked for cash to rise toward 10%. The fund reached 8.0% in March and 9.2% by the end of April, as the March receipt explains. <a href="#receipt" data-go="receipt">Read the March receipt</a>.</p></div>
  <div class="card"><h2>What if the market fell by...</h2>
    <p class="notice warn"><strong>An illustration from the rules, not a forecast.</strong> Real falls can differ.</p>
    <label for="stress">Market fall: <output id="sval">20</output>%</label>
    <input type="range" id="stress" min="5" max="40" step="1" value="20" aria-describedby="ssum">
    <div id="sout" aria-live="polite"></div></div>
  <div class="card notice warn" style="border-left-width:4px"><h2>Who should not use this fund</h2><ul>${f.whoShouldNotUse.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  const draw = () => {
    const m = Number($('#stress').value); $('#sval').textContent = m;
    const lo = m * st.equityLow / 100, hi = m * st.equityHigh / 100;
    const W2 = 600, ax = (v) => 30 + (W2 - 60) * v / 40;
    $('#sout').innerHTML = `<div class="stats"><div class="stat"><div class="small muted">If the market fell by</div><div class="big">${m}%</div></div><div class="stat" style="grid-column:span 2"><div class="small muted">The fund's fall would be roughly</div><div class="big accent">${lo.toFixed(1)}% to ${hi.toFixed(1)}%</div></div></div>
    <svg class="chart" viewBox="0 0 ${W2} 90" role="img" aria-label="Illustrative fall of the fund: ${lo.toFixed(1)} to ${hi.toFixed(1)} percent when the market falls ${m} percent"><line x1="30" x2="${W2 - 30}" y1="55" y2="55" stroke="#8a979e"/>
    ${[0, 10, 20, 30, 40].map((t) => `<text x="${ax(t)}" y="80" font-size="12" text-anchor="middle">${t}%</text>`).join('')}
    <rect x="${ax(lo)}" y="35" width="${Math.max(ax(hi) - ax(lo), 3)}" height="20" fill="#0f5c6e" rx="3"/><circle cx="${ax(m)}" cy="45" r="6" fill="#fff" stroke="#17262e" stroke-width="3"/>
    <text x="${ax(lo)}" y="26" font-size="13" font-weight="700">Fund ${lo.toFixed(1)}% to ${hi.toFixed(1)}%</text></svg>
    <h3 style="margin-top:16px">Which rules respond</h3><ul>
    <li><strong>R2, cash:</strong> ${m >= st.r2TriggerFallPct ? `Likely to apply. Cash would rise toward 10% once fewer than 40% of tracked stocks are above their 200-day average. In March 2026 a market fall of 10.1% did this.` : `Probably not yet. R2 applies only when fewer than 40% of tracked stocks are above their 200-day average, which took a fall of about ${st.r2TriggerFallPct}% or more in March 2026.`}</li>
    <li><strong>R1, equity:</strong> Stays between 65% and 95%.</li>
    <li><strong>R3, stock cap:</strong> Unchanged at 8% of the fund.</li>
    <li><strong>R5, review:</strong> A fall can leave the fund behind its category. If it trails by more than 5 points over 12 months, it must review its approach in public.</li></ul>
    <p class="summary" id="ssum">How this was worked out: the fund holds between 65% and 95% in shares (rule R1). If the market falls ${m}%, the shares part falls about as much, so the whole fund falls about ${lo.toFixed(1)}% to ${hi.toFixed(1)}%. Bonds, cash and other holdings are assumed flat. This is arithmetic from the rules. It is not a forecast and it is not a limit. Basis for the cash trigger: ${esc(st.basis)}</p>`;
  };
  $('#stress').addEventListener('input', draw); draw();
}

// ---------- ASK ----------
let askMode = 'investor', lastAnswers = {};
function renderAsk() {
  const docs = DATA.docs, p = DATA.fund.people;
  const receipts = DATA.receipts.map((r) => `<option value="${r.month}">${monthLabel(r.month)}</option>`).join('');
  $('#panel-ask').innerHTML = `
  <h1>Ask the record</h1>
  <p class="lede">Ask about the fund's rules and receipts. The assistant answers only from the published documents and shows where each answer came from.</p>
  <div class="card"><div class="row"><div><fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:650;margin-bottom:6px">I am</legend><div class="seg" role="radiogroup" aria-label="Who is asking"><label><input type="radio" name="who" value="investor" checked><span>I'm an investor</span></label><label><input type="radio" name="who" value="distributor"><span>I'm a distributor or advisor</span></label></div></fieldset></div>
    <div style="flex:0 0 auto"><span class="badge" id="modebadge" hidden>Demo mode</span></div></div>
    <p class="small muted" style="margin:12px 0 0">Answers are produced by an AI assistant from published documents. The fund manager is responsible for the documents. Contact: ${esc(p.assistantContact)} (fictional). Please do not type personal details.</p></div>
  <div class="card" id="chatcard"><div id="chat" class="chat" role="log" aria-live="polite" aria-label="Conversation"></div>
    <form id="askform"><label for="q">Your question</label><div class="row"><div style="flex:3 1 260px"><input id="q" maxlength="500" autocomplete="off" placeholder="Did the fund follow its rules in March?"></div><div style="flex:0 0 auto"><button class="btn" id="send">Ask</button></div></div></form>
    <p class="small muted" style="margin:12px 0 4px">Try one of these:</p><div id="examples"></div></div>
  <div id="distributor" hidden>
    <div class="card"><h2>Distributor sheet</h2><p class="small muted">Facts only. This is not a recommendation.</p>
      <div class="row no-print"><div><label for="smonth">Month</label><select id="smonth">${receipts}</select></div></div>
      <div id="sheet" class="sheet" style="margin-top:12px"></div>
      <div class="row no-print" style="margin-top:12px"><button class="btn" id="copy" type="button">Copy as plain text for a client message</button><button class="btn ghost" id="sprint" type="button">Print or save as PDF</button></div><p class="small" id="copied" role="status"></p></div>
    <div class="card no-print"><h2>Data feed</h2><p>Every rule, every month, as one file. For your own records or systems.</p><p><a class="btn ghost" style="display:inline-block;text-decoration:none;line-height:1.6" href="/api/feed.csv" download>Download CSV</a> <a class="btn ghost" style="display:inline-block;text-decoration:none;line-height:1.6" href="/api/feed.json" download>Download JSON</a></p></div></div>
  <div class="card"><h2>The documents</h2><p class="small muted">The assistant uses only these. Open any section to read it.</p>
    ${docs.map((d) => `<details><summary>${esc(d.title)}</summary><p>${d.sections.map((s) => `<button class="src" data-src="${s.id}">${esc(s.section)}</button>`).join('')}</p></details>`).join('')}</div>`;
  const ex = ['Did the fund follow its rules in March 2026?', 'What does rule R3 say?', 'What was the largest fall so far?', 'What is a 200-day average?'];
  $('#examples').innerHTML = ex.map((q) => `<button class="src" data-q="${esc(q)}">${esc(q)}</button>`).join('');
  document.querySelectorAll('input[name=who]').forEach((el) => el.addEventListener('change', () => { askMode = el.value; $('#distributor').hidden = askMode !== 'distributor'; if (askMode === 'distributor') drawSheet(); }));
  $('#askform').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#q').value.trim(); if (v) ask(v); });
  $('#panel-ask').addEventListener('click', (e) => {
    const s = e.target.closest('[data-src]'); if (s) return openPassage(s.dataset.src);
    const q = e.target.closest('[data-q]'); if (q) return ask(q.dataset.q);
    const r = e.target.closest('[data-report]'); if (r) return report(r);
  });
  $('#smonth').value = latest().month; $('#smonth').addEventListener('change', drawSheet);
  $('#copy').addEventListener('click', copySheet); $('#sprint').addEventListener('click', () => window.print());
  applyConfig();
  if (!CONFIG.enabled) addMsg('bot', 'The assistant is switched off. The documents below are still available.');
}
function applyConfig() {
  const b = $('#modebadge'); if (!b) return; b.hidden = false; b.textContent = CONFIG.aiMode ? 'AI mode' : 'Demo mode';
  b.title = CONFIG.aiMode ? 'Answers are written by an AI model from the documents.' : 'No AI key is set. Answers are the closest passage from the documents.';
  if (!CONFIG.enabled) { $('#q').disabled = true; $('#send').disabled = true; b.textContent = 'Assistant off'; }
}
function addMsg(kind, html) { const d = document.createElement('div'); d.className = 'msg ' + kind; d.innerHTML = `<span class="who">${kind === 'user' ? 'You' : 'Assistant'}</span>` + html; $('#chat').appendChild(d); $('#chat').scrollTop = $('#chat').scrollHeight; return d; }
async function ask(question) {
  $('#q').value = ''; addMsg('user', esc(question));
  const wait = addMsg('bot', '<span class="muted">Checking the record…</span>');
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, mode: askMode }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Request failed');
    const idx = {}; (j.sources || []).forEach((s, i) => { idx[s.id] = i + 1; });
    const body = esc(j.answer).replace(/\[([a-z0-9-]+#\d+)\]/g, (_, id) => idx[id] ? `<button class="src n" data-src="${id}" aria-label="Source ${idx[id]}">${idx[id]}</button>` : '');
    const key = 'a' + Date.now(); lastAnswers[key] = { question, answer: j.answer, sources: (j.sources || []).map((s) => s.id) };
    let h = body;
    if (j.sources && j.sources.length) h += `<div style="margin-top:8px"><span class="small muted">Sources: </span>${j.sources.map((s, i) => `<button class="src" data-src="${s.id}">${i + 1}. ${esc(s.label)}</button>`).join('')}</div>`;
    if (j.related && j.related.length) h += `<div><span class="small muted">Also see: </span>${j.related.map((s) => `<button class="src" data-src="${s.id}">${esc(s.label)}</button>`).join('')}</div>`;
    if (j.suggestions && j.suggestions.length) h += `<div style="margin-top:8px"><span class="small muted">Questions I can answer: </span>${j.suggestions.map((q) => `<button class="src" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
    if (j.showFalls) { const f = DATA.fund.largestFall; h += `<div class="notice" style="margin-top:8px"><strong>Past fall.</strong> Largest fall so far: ${f.depthPct}% over four weeks to the end of March 2026. Back to its pre-fall level by the end of ${monthLabel(f.recoveredMonthEnd)}. Past figures, not a promise. <a href="#fall" data-go="fall">Open the fall note</a>.</div>`; }
    if (!j.disabled) h += `<div style="margin-top:8px"><button class="src" data-report="${key}">Report a wrong answer</button></div>`;
    wait.innerHTML = '<span class="who">Assistant</span>' + h;
  } catch (e) { wait.innerHTML = `<span class="who">Assistant</span><span class="errtxt">Something went wrong: ${esc(e.message)}. Please try again.</span>`; }
  $('#chat').scrollTop = $('#chat').scrollHeight;
}
async function report(btn) {
  const a = lastAnswers[btn.dataset.report]; btn.disabled = true;
  try { await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) }); btn.textContent = 'Thank you. Logged for review.'; } catch { btn.textContent = 'Could not send'; btn.disabled = false; }
}
async function openPassage(id) {
  const d = $('#passage');
  try { const p = await (await fetch('/api/passage/' + encodeURIComponent(id))).json(); $('#passage-title').textContent = p.label; $('#passage-text').textContent = p.text; $('#passage-id').textContent = 'Source id: ' + p.id; d.showModal(); } catch { /* ignore */ }
}
function sheetData(month) {
  const r = DATA.receipts.find((x) => x.month === month), agg = DATA.ledger.aggregate;
  return { r, ledger: `Over the 12 months to November 2026 the fund returned ${sgn(agg.fundReturnPct, 2)}. The average investor return was ${sgn(agg.averageInvestorReturnPct, 2)} (based on ${agg.n} fictional investors). Illustration of method.` };
}
function drawSheet() {
  const m = $('#smonth').value, { r, ledger } = sheetData(m), gaps = r.rules.filter((x) => x.reason);
  $('#sheet').innerHTML = `<h3>${esc(DATA.fund.name)}: ${monthLabel(m)}</h3>
  <table class="stack"><thead><tr><th>Rule</th><th>What the fund said it would do</th><th>What it did</th><th>Gap</th><th>Status</th></tr></thead><tbody>${r.rules.map((x) => `<tr><td data-h="Rule"><strong>${x.id}</strong> ${esc(x.title)}</td><td data-h="Said">${esc(x.said)}</td><td data-h="Did">${esc(x.did)}</td><td data-h="Gap">${esc(x.gapText)}</td><td data-h="Status">${chip(x.status)}</td></tr>`).join('')}</tbody></table>
  <h4 style="margin:12px 0 4px">Gaps and reasons</h4>${gaps.length ? gaps.map((g) => `<p><strong>${g.id}:</strong> ${esc(g.reason)}</p>`).join('') : '<p>No gaps this month.</p>'}
  <p><strong>Fund return:</strong> ${sgn(r.fundReturnPct)}. Benchmark: ${sgn(r.benchmarkReturnPct)}. Past figures, not a promise.</p><p><strong>Ledger line:</strong> ${esc(ledger)}</p>
  <p class="small muted">Facts from the fund's published receipt for ${monthLabel(m)}. Fictional fund and data. Not investment advice.</p>`;
}
function sheetText() {
  const m = $('#smonth').value, { r, ledger } = sheetData(m), gaps = r.rules.filter((x) => x.reason);
  return [`${DATA.fund.name}: ${monthLabel(m)} (fictional fund, facts only)`, '',
    ...r.rules.map((x) => `${x.id} ${x.title} [${STATUS[x.status][0]}]\n  Said: ${x.said}\n  Did: ${x.did}\n  Gap: ${x.gapText}`), '',
    gaps.length ? 'Gaps and reasons:\n' + gaps.map((g) => `- ${g.id}: ${g.reason}`).join('\n') : 'No gaps this month.', '',
    `Fund return ${sgn(r.fundReturnPct)}; benchmark ${sgn(r.benchmarkReturnPct)} (past figures, not a promise).`, ledger, '',
    'Illustrative prototype. Fictional fund and data. Not investment advice.'].join('\n');
}
async function copySheet() {
  const t = sheetText(), s = $('#copied');
  try { await navigator.clipboard.writeText(t); s.textContent = 'Copied.'; } catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); s.textContent = 'Copied.'; } catch { s.textContent = 'Could not copy. Select the text above and copy it.'; } ta.remove(); }
}

// ---------- start ----------
async function init() {
  buildTabs();
  try {
    [DATA, CONFIG] = await Promise.all([fetch('/api/data').then((r) => r.json()), fetch('/api/config').then((r) => r.json())]);
    $('#loading').remove();
    renderHome(); renderRulebook(); renderReceipt(); renderLedger(); renderFall(); renderAsk();
    go(location.hash.slice(1) || 'home', false);
  } catch (e) { $('#loading').innerHTML = '<span class="errtxt">The record could not be loaded. Please refresh the page.</span>'; }
}
init();
})();
