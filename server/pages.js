// Server-rendered pages. Every route returns real content on first paint.
const store = require('./store'), corpus = require('./corpus'), feed = require('./feed'), cons = require('./console');
const V = require('../shared/views'), M = require('../shared/metrics'), Rules = require('../shared/rules'), docgen = require('../shared/docgen');
const { layout, chatShell, guards } = require('./layout');
const { esc, icon, chip, count, sgn, ring, cr } = V;
const { monthLabel } = Rules;
const na = '<span class="na" title="Not available: the fund is too young">\u2013</span>';
const ret = (n) => (n === null || n === undefined ? na : `<span class="${n < 0 ? 'neg' : ''}">${sgn(n)}</span>`);
const stars = (n) => (n ? `<span class="rate">${icon('star')}${n} of 5</span>` : '<span class="muted">No rating yet</span>');
const bundle = (F) => ({ ...F });
const age = (m) => (m >= 24 ? `${Math.floor(m / 12)} years` : `${m} months`);

// ---------- fund card (used on the list, home and compare) ----------
function fundCard(r, o = {}) {
  const proc = r.hasRecord ? ring(r.score, { size: 64 }) : ring(0, { size: 64, none: true });
  const tag = r.receiptCount ? '<span class="tag proc">Publishes monthly receipt</span>' : r.hasRecord ? '<span class="tag proc part">Publishes annual rule note</span>' : '<span class="tag">Factsheet only</span>';
  return `<article class="fcard${r.hasRecord ? ' has' : ''}" data-id="${r.id}"><div class="fc-main"><h3><a href="/funds/${r.id}">${esc(r.name)}</a></h3><p class="fc-meta">${esc(r.house)} · ${esc(r.category)} · ${age(r.ageMonths)} old</p><div class="fc-tags">${tag}${r.latestStatus ? `<span class="fc-rc">${chip(r.latestStatus)}<small>${V.monYY(r.latestMonth)}</small></span>` : ''}</div></div>
    <dl class="fc-stats"><div><dt>1-year return</dt><dd class="tnum">${ret(r.ret1y)}</dd></div><div><dt>3-year, a year</dt><dd class="tnum">${ret(r.ret3y)}</dd></div><div><dt>Fund size</dt><dd class="tnum">${cr(r.sizeCrore)}</dd></div><div><dt>Yearly fee</dt><dd class="tnum">${r.expense}%</dd></div><div><dt>Rating</dt><dd>${stars(r.stars)}</dd></div></dl>
    <div class="fc-proc"><a href="/funds/${r.id}?tab=receipt#score" class="fc-ring">${proc}</a><span class="fc-pl">${r.hasRecord ? 'Process Score' : 'No process record'}</span></div>
    ${o.noCompare ? '' : `<label class="fc-cmp"><input type="checkbox" data-compare="${r.id}" data-name="${esc(r.name)}"><span>Compare</span></label>`}</article>`;
}

// ---------- home ----------
const STEP_ART = [
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="8" y="26" width="104" height="8" rx="4" fill="#E7E4DC"/><rect x="34" y="26" width="56" height="8" rx="4" fill="#2DD4A7"/><circle cx="62" cy="30" r="8" fill="#fff" stroke="#0B1020" stroke-width="1.5"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="22" y="4" width="76" height="48" rx="6" fill="#fff" stroke="#0B1020" stroke-width="1.5"/><path d="M32 18h24M32 28h24M32 38h24" stroke="#0B1020" stroke-width="1.5" stroke-linecap="round"/><circle cx="82" cy="18" r="4" fill="#2DD4A7"/><circle cx="82" cy="28" r="4" fill="#F5B544"/><circle cx="82" cy="38" r="4" fill="#6C7BFF"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="26" y="10" width="26" height="40" rx="4" fill="#2DD4A7"/><rect x="68" y="30" width="26" height="20" rx="4" fill="#6C7BFF"/><path d="M52 8h16" stroke="#0B1020" stroke-width="1.5" stroke-dasharray="3 3"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="12" y="6" width="68" height="22" rx="10" fill="#fff" stroke="#0B1020" stroke-width="1.5"/><rect x="40" y="32" width="68" height="18" rx="9" fill="#0B1020"/><path d="M24 17h40" stroke="#0B1020" stroke-width="1.5" stroke-linecap="round"/><path d="M54 41h40" stroke="#2DD4A7" stroke-width="1.5" stroke-linecap="round"/></svg>',
];
const STEPS = [['Rules in ranges', 'Each fund can publish its rules as allowed ranges, with the reason for each and a dated change log.'], ['Monthly receipt', 'Each month: what each rule said, what the fund did, the gap, and why.'], ['Investor-return ledger', 'Fund return next to what investors actually earned, with the sample size.'], ['Ask the record', 'An assistant that reads the published documents, shows its sources, and refuses to advise.']];
const FAQ = [
  ['Is this a real platform?', 'No. The funds, the fund houses, the people and every number are made up. This is a prototype that shows a method. Nothing here can be bought, and there is no sign-in or payment.'],
  ['How can a fund show its rules without giving away its strategy?', 'Rules are published as ranges. They say what the fund will not do, such as holding more than 8% in one stock. They do not say how it picks stocks. The receipt shows whether the fund stayed inside its ranges, not what it bought.'],
  ['What happens when a fund breaks a rule?', 'It shows on that month\'s receipt as a gap with a plain written reason, and it is counted in the fund\'s Process Score. A named independent firm checks the receipts against the fund\'s records. If a fund trails its category by more than its published trigger, it must review its approach in public.'],
  ['Does a high Process Score mean a good fund?', 'No. The score measures how open a fund is and whether it follows its own rules. It does not measure performance. A fund can follow every rule and still lose money, and the site says so on every receipt.'],
  ['How is investor return different from fund return?', 'Fund return chains each month\'s result and ignores when money moved. Investor return counts when money was added or taken out. If you add money just before a fall, your return is lower than the fund\'s. The ledger shows both side by side.'],
  ['Can the assistant give advice?', 'No. It answers only from the published documents, shows the source for every answer, says "That is not in the record" when it does not know, and refuses to advise, forecast or rank funds. The fund manager is responsible for the documents, and there is a named human contact.'],
];
function rankDemo(rows) {
  const byRet = rows.slice().sort((a, b) => (b.ret1y === null) - (a.ret1y === null) || b.ret1y - a.ret1y), byScore = rows.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const col = (arr, key, title, fmt) => `<div class="rk"><h3>${title}</h3><ol>${arr.map((r, i) => `<li class="${r.id === 'meridian-rules' ? 'me' : ''}"><span class="rk-n tnum">${i + 1}</span><span class="rk-name">${esc(r.name)}</span><b class="tnum">${fmt(r)}</b></li>`).join('')}</ol></div>`;
  return `<div class="rkgrid reveal">${col(byRet, 'ret1y', 'Sorted by 1-year return', (r) => (r.ret1y === null ? '\u2013' : sgn(r.ret1y)))}${col(byScore, 'score', 'Sorted by Process Score', (r) => (r.hasRecord ? r.score : 'No record'))}</div>`;
}
function home() {
  const rows = store.list(), F1 = store.get('meridian-rules'), D = bundle(F1), l = V.latest(D), c = M.counts(F1.receipts), f = F1.fund;
  const feat = ['meridian-rules', 'meridian-steady', 'northwind-large', 'meridian-liquid'].map((id) => rows.find((r) => r.id === id));
  const body = `
<section id="top" class="hero"><div class="mesh" aria-hidden="true"></div><div class="wrap">
  <div class="herocard"><div class="hc-copy"><p class="chip-eyebrow"><span class="live-dot"></span>A fund platform where funds show their work</p>
    <h1><span class="nb">Don't trust us.</span> <em class="nb">Check us.</em></h1><p class="hero-sub">Every month, each fund shows what its own rules said, what it did, and why.</p>
    <div class="hero-cta"><a class="btn primary lg" href="/funds">Browse funds ${icon('arrow')}</a><a class="btn glass lg" href="/funds/meridian-rules?tab=receipt#fund-body">Read a live receipt</a></div>
    <p class="hero-note">Ten fictional funds. Sort them the usual way, then see what a published record adds.</p></div>
    <div class="hc-device"><div class="device" aria-label="The latest receipt for ${esc(f.name)}"><div class="dv-bar"><i></i><i></i><i></i><span>${esc(f.name)} · ${monthLabel(l.month)}</span></div><div class="dv-body">${V.receiptDoc(D, l.month, { pulse: true, compact: true })}</div></div></div></div>
  <ul class="strip" aria-label="Meridian Rules Fund at a glance"><li><b class="tnum">${count(F1.receipts.length)}</b><span>receipts published</span></li><li><b class="tnum">${count(c.noGap)} <small>of ${c.n}</small></b><span>months without a gap</span></li><li><b class="tnum">${count(c.explained)}</b><span>gaps, all explained in writing</span></li><li><b class="tnum">${count(f.managersOwnMoney.shareOfLiquidWealthPct, 0, '%')}</b><span>of the managers' liquid wealth is in the fund</span></li></ul>
  <p class="strip-note">Meridian Rules Fund (illustrative). All figures are fictional.</p></div></section>

<section class="sec ivory"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">Why a receipt</p><h2>A young fund can't show a long record. <em>It can show a checkable one.</em></h2><p class="lede">Sorted the usual way, a new fund sits low or mid-table. Sorted by Process Score, the funds that publish what their rules said and what they did come first. Same ten funds, two orders.</p></div>${rankDemo(rows)}
  <p class="foot-note">Process Score measures openness and rule-following, not performance. <a href="/about#score">How it is worked out</a>.</p></div></section>

<section id="how" class="sec"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">How it works</p><h2>Four things a fund <em>can publish</em></h2></div><div class="steps-wrap"><div class="steps-line" aria-hidden="true"><i></i></div><ol class="steps">${STEPS.map(([t, d], i) => `<li class="step reveal"><span class="step-n">${i + 1}</span><div class="step-art">${STEP_ART[i]}</div><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol></div></div></section>

<section class="sec ivory"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">Funds to explore</p><h2>Four funds, <em>four kinds of record</em></h2><p class="lede">A new fund with a full record, a new fund that followed its rules and still trailed its category, an old large fund with no process record, and a simple liquid fund.</p></div><div class="flist feat">${feat.map((r) => fundCard(r, { noCompare: true })).join('')}</div><p class="more"><a class="btn ghost" href="/funds">See all ${rows.length} funds ${icon('arrow')}</a></p></div></section>

<section class="sec dark lab-cta"><div class="mesh2" aria-hidden="true"></div><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">Choice Lab</p><h2>See what <em>you</em> reach for</h2><p class="lede">Three quick screens, three funds each. Pick one, or none. We show what your picks leaned toward. It is a demo of how a fund house could test its own pages.</p><p><a class="btn primary lg" href="/lab">Try the Choice Lab ${icon('arrow')}</a></p></div></div></section>

<section class="sec"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">Questions</p><h2>Plain answers</h2></div><div class="faq reveal">${FAQ.map(([q, a]) => `<details><summary>${esc(q)}${icon('plus')}</summary><p>${esc(a)}</p></details>`).join('')}</div></div></section>`;
  return layout({ title: 'Funds that show their work', path: '/', body, ctx: { page: 'home' } });
}

// ---------- fund list ----------
const SORTS = { ret1y: ['1-year return', 'desc'], ret3y: ['3-year return', 'desc'], expense: ['Expense ratio', 'asc'], size: ['Fund size', 'desc'], stars: ['Star rating', 'desc'], score: ['Process Score', 'desc'] };
const SORTKEY = { ret1y: 'ret1y', ret3y: 'ret3y', expense: 'expense', size: 'sizeCrore', stars: 'stars', score: 'score' };
function filterSort(q) {
  let rows = store.list();
  const text = String(q.q || '').trim().toLowerCase();
  if (q.cat) rows = rows.filter((r) => r.category === q.cat);
  if (q.house) rows = rows.filter((r) => r.house === q.house);
  if (q.rec === '1') rows = rows.filter((r) => r.hasRecord);
  if (text) rows = rows.filter((r) => (r.name + ' ' + r.house + ' ' + r.category).toLowerCase().includes(text));
  const sort = SORTS[q.sort] ? q.sort : 'ret1y', key = SORTKEY[sort], dir = SORTS[sort][1] === 'asc' ? 1 : -1;
  rows.sort((a, b) => { const x = a[key], y = b[key]; if (x === null || x === undefined) return (y === null || y === undefined) ? a.name.localeCompare(b.name) : 1; if (y === null || y === undefined) return -1; return (x - y) * dir || a.name.localeCompare(b.name); });
  return { rows, sort };
}
function listHtml(q) {
  const { rows, sort } = filterSort(q);
  return `<h2 class="sr">Fund list</h2><div class="list-h"><p class="sorted"><span class="chip-s">Sorted by: ${SORTS[sort][0]}${sort === 'score' ? ' (with process record)' : ' (conventional)'}</span> <span class="muted">${rows.length} fund${rows.length === 1 ? '' : 's'}</span></p></div>
  <div class="flist">${rows.length ? rows.map((r) => fundCard(r)).join('') : '<p class="card quiet">No fund matches these filters. <a href="/funds">Clear filters</a>.</p>'}</div>
  ${sort !== 'score' ? '<p class="small muted list-note">Funds younger than 3 years show no 3-year return or star rating. Past returns are not a promise.</p>' : '<p class="small muted list-note">The Process Score measures how open a fund is and whether it follows its own rules. It is not a rating of performance.</p>'}`;
}
function funds(q) {
  const rows = store.list(), cats = [...new Set(rows.map((r) => r.category))].sort(), houses = [...new Set(rows.map((r) => r.house))].sort(), sort = SORTS[q.sort] ? q.sort : 'ret1y';
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">Funds</p><h1 class="h1s">Ten funds. <em>One record each.</em></h1><p class="lede">Sort and filter like any fund platform. Then open a fund to read its rules and its monthly receipts.</p></div></section>
<section class="sec tight"><div class="wrap"><form id="flt" class="filters" action="/funds" method="get">
  <fieldset class="sortset"><legend>Sort by</legend><div class="sortseg">${Object.entries(SORTS).map(([k, [l]]) => `<label class="${k === 'score' ? 'proc' : ''}"><input type="radio" name="sort" value="${k}"${k === sort ? ' checked' : ''}><span>${k === 'score' ? 'Process Score' : l}</span></label>`).join('')}</div></fieldset>
  <div class="frow"><label>Category<select name="cat"><option value="">All categories</option>${cats.map((c) => `<option${q.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Fund house<select name="house"><option value="">All fund houses</option>${houses.map((c) => `<option${q.house === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label class="srch">Search<input type="search" name="q" value="${esc(q.q || '')}" placeholder="Fund name"></label><label class="check"><input type="checkbox" name="rec" value="1"${q.rec === '1' ? ' checked' : ''}><span>Publishes a process receipt</span></label><button class="btn ghost" type="submit">Apply</button></div></form>
  <div id="list" aria-live="polite">${listHtml(q)}</div></div></section>
<div class="cmp-tray" id="cmp-tray" hidden><span id="cmp-txt">0 selected</span><a class="btn primary sm" id="cmp-go" href="/compare">Compare ${icon('arrow')}</a><button class="btn ghost sm" type="button" id="cmp-clear">Clear</button></div>`;
  return { html: layout({ title: 'Funds', path: '/funds', body, ctx: { page: 'list' } }), list: listHtml(q) };
}

// ---------- fund page ----------
const TABS = [['overview', 'Overview'], ['receipt', 'Process receipt'], ['rulebook', 'Rulebook'], ['return', 'Investor return'], ['fall', 'Fall note'], ['docs', 'Documents'], ['ask', 'Ask the record']];
function fundHeader(F, row, ps) {
  const f = F.fund, last = F.receipts[F.receipts.length - 1], fall = f.largestFall, rec = store.hasRecord(F);
  const proof = rec ? `${last ? `<a class="proof" href="/funds/${F.id}?tab=receipt&amp;m=${last.month}#fund-body" data-soft="fund-body">${chip(M.monthStatus(last))}<small>${monthLabel(last.month)} receipt</small></a>` : '<span class="proof"><small>Annual rule note only, no monthly receipts</small></span>'}${f.managersOwnMoney ? `<span class="proof">${icon('person')}<span>Managers' own money <b class="tnum">${f.managersOwnMoney.shareOfLiquidWealthPct}%</b> of liquid wealth</span></span>` : ''}${f.independentChecker ? `<span class="proof">${icon('shield')}<span>Independent check <b>${f.independentChecker.date}</b></span></span>` : ''}` : '<span class="proof none"><span>This fund publishes no rulebook or monthly receipt, so its process cannot be checked here.</span></span>';
  const strip = fall.depthPct > 0 ? `Largest fall so far <b class="tnum">\u2212${fall.depthPct}%</b> (to ${monthLabel(fall.lowMonthEnd)}), ${fall.recoveredMonthEnd ? `back by ${monthLabel(fall.recoveredMonthEnd)}` : 'not yet recovered'}. ${f.stress ? `What the rules do: raise cash toward ${f.stress.cashTarget}%.` : rec ? '' : 'No published rules to apply in a fall.'}` : 'No fall from a month-end high so far. That does not mean it cannot fall.';
  return `<section class="fhead"><div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/funds">Funds</a> ${icon('arrow', 'inl')} <span>${esc(f.name)}</span></nav>
  <div class="card fh2"><div class="fh2-top"><div><p class="eyebrow-s">${esc(f.house)} · <span class="tagc">${esc(f.category)}</span></p><h1>${esc(f.name)} <span class="ill">(illustrative)</span></h1></div>
  <a class="fh2-score" href="/funds/${F.id}?tab=receipt#score" data-soft="fund-body">${rec ? ring(ps.total, { size: 92 }) : ring(0, { size: 92, none: true })}<span class="fh2-sl"><b>${rec ? 'Process Score' : 'No process record'}</b><small>Transparency, not performance</small></span></a></div>
  <dl class="fh2-stats"><div><dt>NAV</dt><dd class="tnum">Rs ${row.nav.toFixed(2)}</dd></div><div><dt>1-year return</dt><dd class="tnum">${ret(row.ret1y)}</dd></div><div><dt>Fund size</dt><dd class="tnum">${cr(f.sizeCrore)}</dd></div><div><dt>Yearly fee</dt><dd class="tnum">${f.fees.yearlyFeePct}%</dd></div><div><dt>Risk level</dt><dd>${esc(f.risk)}</dd></div><div><dt>Rating</dt><dd>${stars(f.stars)}</dd></div></dl>
  <div class="fh2-proof">${proof}</div>
  <p class="fallstrip">${icon('fall')}<span>${strip} <a href="/funds/${F.id}?tab=fall#fund-body" data-soft="fund-body">Read the fall note</a></span></p>
  <div class="fh2-act"><label class="btn ghost cmpbtn"><input type="checkbox" data-compare="${F.id}" data-name="${esc(f.name)}"><span>Compare</span></label><button class="btn primary" type="button" data-open-dock>${icon('chat')}Ask the record</button></div></div></div></section>`;
}
function ghostReceipt() {
  return `<div class="rdoc ghost" aria-hidden="true"><header class="rdoc-h"><div><p class="eyebrow-s">Preview of a process receipt</p><p class="rdoc-t">Month</p></div></header><div class="rrows">${['Rule 1', 'Rule 2', 'Rule 3'].map((r) => `<div class="rrow"><div class="rr-sum"><div class="rr-main"><div class="rr-id"><span class="rid">${r.slice(-1)}</span><span class="rr-title">${r}</span></div><p class="rr-said">What the rule said</p></div><div class="rr-mid"><div class="rbar"><div class="rbar-track"><span class="rbar-band" style="left:25%;width:50%"></span></div></div><p class="rr-did">What the fund did, and the gap</p></div><div class="rr-end"><span class="chip">Status</span></div></div></div></div>`).join('')}</div><footer class="rdoc-f"><p>Signed by the fund manager and the compliance head.</p></footer></div>`;
}
function emptyState(F, what) {
  return `<div class="empty card"><h3>${what === 'receipt' ? 'No receipts for this fund' : what === 'rulebook' ? 'No rulebook for this fund' : 'Nothing published'}</h3><p>This fund publishes no rulebook or monthly receipt, so its process cannot be checked here. Its factsheet is its only published document. Funds that publish a record are marked on the <a href="/funds?rec=1">fund list</a>.</p><p class="muted small">Below is a muted preview of what a receipt would contain.</p>${ghostReceipt()}</div>`;
}
const TAB_FN = {
  overview(F, row, ps, q) {
    const D = bundle(F), n = F.returns.length, rng = n >= 12 ? '1Y' : 'MAX', kf = F.fund;
    const avail = (k) => (k === 'MAX' || k === '1M' || k === '6M' ? true : n >= (k === '1Y' ? 12 : 36));
    const people = kf.people.managers.map((m, i) => `<li>${icon('user')}<span><b>${esc(m)}</b><small>${i === 0 ? 'Lead manager' : 'Co-manager'}</small></span></li>`).join('');
    return `<div class="ov-grid"><div class="card navcard"><div class="nav-h"><h3>NAV against benchmark</h3><div class="ranges" role="group" aria-label="Chart range">${V.RANGES.map(([k]) => `<button type="button" data-range="${k}" aria-pressed="${k === rng}"${avail(k) ? '' : ' disabled'}>${k}</button>`).join('')}</div></div><div id="nav-chart">${V.navChart(D, rng)}</div><p class="nav-leg" id="nav-leg">${V.navLegend(D, rng)}</p><p class="small muted">Both lines start at 100 at the beginning of the range. Past figures. Not a promise of future returns.</p></div>
      <div class="card"><h3>Returns</h3>${V.returnsTable(D)}<p class="small muted">Returns over a year are shown as a yearly rate. Past figures.</p></div>
      <div class="card keyf"><h3>Key facts</h3><dl><div><dt>Launched</dt><dd class="tnum">${kf.launched} (${age(n)})</dd></div><div><dt>Benchmark</dt><dd>${esc(kf.benchmark.replace(' (fictional)', ''))}</dd></div><div><dt>Category</dt><dd>${esc(kf.category)}</dd></div><div><dt>Minimum investment</dt><dd>${esc(kf.minInvestment)}</dd></div><div><dt>Exit fee</dt><dd>${esc(kf.fees.exitFee)}</dd></div><div><dt>Yearly turnover</dt><dd class="tnum">${kf.turnoverPct}%</dd></div></dl><h4>Managers</h4><ul class="mgrs">${people}</ul></div>
      <div class="card wide"><h3>Holdings</h3>${V.holdingsBlock(D)}</div>
      <div class="card wide procteaser"><div>${rec(F) ? ring(ps.total, { size: 72 }) : ring(0, { size: 72, none: true })}</div><div><h4>${rec(F) ? 'This fund publishes its process' : 'This fund publishes no process record'}</h4><p class="muted">${rec(F) ? `Read what its rules said and what it did, month by month. Process Score ${ps.total}, which measures openness and rule-following, not performance.` : 'Its rules and monthly decisions cannot be checked here. Funds that publish a record can be.'}</p></div><a class="btn ${rec(F) ? 'primary' : 'ghost'}" href="/funds/${F.id}?tab=receipt#fund-body" data-soft="fund-body">${rec(F) ? 'Open the receipt' : 'See what is missing'} ${icon('arrow')}</a></div></div>`;
  },
  receipt(F, row, ps, q) {
    const D = bundle(F);
    if (!F.receipts.length) return `${F.rulebook ? `<div class="card quiet"><h3>No monthly receipts</h3><p class="muted">This fund shares its rules once a year in a note. It publishes no monthly receipts, so what it did each month cannot be checked here. <a href="/funds/${F.id}?tab=rulebook#fund-body" data-soft="fund-body">Read the annual rule note</a>.</p></div>` : emptyState(F, 'receipt')}${V.scorePanel(ps)}`;
    const month = F.receipts.some((r) => r.month === q.m) ? q.m : F.receipts[F.receipts.length - 1].month, c = M.counts(F.receipts);
    return `<div class="panel-head"><div><h3>Month by month</h3><p class="muted">Pick a month. Each rule shows what it said, what the fund did, and the gap. ${c.on} on rule · ${c.near} near the edge · ${c.explained} off rule and explained.</p></div><button class="btn ghost sm" type="button" data-print="receipt">${icon('download')}Download PDF</button></div>${V.timeline(D, month, `/funds/${F.id}?tab=receipt`)}<div id="receipt-doc" class="print-area">${V.receiptDoc(D, month)}</div><p class="muted small mt">${F.receipts.length} receipts published. A fund can follow all its rules and still lose money.</p>${V.scorePanel(ps)}`;
  },
  rulebook(F) { const D = bundle(F); return F.rulebook ? V.rulebookPanel(D, F.rulebook.published) : emptyState(F, 'rulebook'); },
  return(F) { const D = bundle(F); return V.ledgerPanel(D, V.ledgerState(D, 'worked')); },
  fall(F) { return V.fallPanel(bundle(F)); },
  docs(F, row, ps, q) {
    const docs = corpus.publicDocs(F.id).concat(corpus.publicDocs('site').filter((d) => F.rulebook || F.receipts.length ? true : d.doc !== 'funds' && d.doc !== 'methods' ? false : false)), site = corpus.publicDocs('site').filter((d) => d.doc !== 'funds');
    const all = [...docs.map((d) => ({ ...d, key: d.doc })), ...site.filter((d) => !docs.some((x) => x.doc === d.doc)).map((d) => ({ ...d, key: 'site/' + d.doc, title: d.title + ' (shared)' }))];
    const sel = all.find((d) => d.key === q.doc) || all[0], ch = corpus.chunks().filter((c) => (sel.key.startsWith('site/') ? c.scope === 'site' && c.doc === sel.doc : c.fund === F.id && c.doc === sel.doc));
    const group = (t, arr) => arr.length ? `<p class="foot-h dk">${t}</p>${arr.map((d) => `<a href="/funds/${F.id}?tab=docs&amp;doc=${encodeURIComponent(d.key)}#fund-body" data-soft="fund-body"${d.key === sel.key ? ' aria-current="true"' : ''}>${esc(d.title)}</a>`).join('')}` : '';
    const rc = all.filter((d) => d.doc.startsWith('receipt-')), other = all.filter((d) => !d.doc.startsWith('receipt-'));
    return `<div class="docs-grid"><nav class="doclist card" aria-label="Documents">${group('Documents', other)}${group('Monthly receipts', rc)}</nav><article class="docview card"><p class="eyebrow-s">${F.fund.name} · published document</p><h3>${esc(sel.title)}</h3>${ch.map((c) => `<section id="s-${c.id.replace(/[^a-z0-9]/gi, '-')}"><h4>${esc(c.section)}</h4><p>${esc(c.text)}</p><p class="srcid">Source id <code>${esc(c.id)}</code></p></section>`).join('')}</article></div>`;
  },
  ask(F) {
    return `<div class="ask-grid"><div><h3>Ask the record</h3><p class="muted">Ask about ${esc(F.fund.name)}'s published documents. The assistant helps you read the record. It is not a reason to trust a fund.</p>${guards()}<p class="small muted">Prefer a person? ${esc(F.fund.people.assistantContact)} (fictional).</p></div><div class="card chatcard">${chatShell({ page: 'fund', fund: F.id }, { id: 'main' })}</div></div>`;
  },
};
const rec = (F) => store.hasRecord(F);
function fund(id, q) {
  const F = store.get(id); if (!F) return null;
  const row = store.listRow(F), ps = M.processScore(F, store.AS_OF), tab = TAB_FN[q.tab] ? q.tab : 'overview', D = bundle(F);
  const inner = TAB_FN[tab](F, row, ps, q);
  const bodyOnly = `<nav class="tabs" aria-label="Fund sections">${TABS.map(([k, l]) => `<a href="/funds/${id}?tab=${k}#fund-body" data-soft="fund-body"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav><div class="tabpanel" id="tabpanel"><h2 class="sr">${TABS.find((t) => t[0] === tab)[1]}</h2>${inner}</div>`;
  const boot = { fund: id, returns: F.returns.map((r) => ({ month: r.month, fund: r.fund, bench: r.bench, cat: r.cat })), fundInfo: { name: F.fund.name, launched: F.fund.launched, stress: F.fund.stress, people: F.fund.people }, rulebook: F.rulebook, ledger: F.ledger ? { defaults: F.ledger.defaults, workedExample: F.ledger.workedExample } : null, receipts: undefined };
  const html = layout({ title: `${F.fund.name} (illustrative)`, desc: `${F.fund.name} (illustrative): returns, rules and monthly process receipts. Fictional fund.`, path: '/funds/' + id, ctx: { page: 'fund', fund: id }, boot, body: `${fundHeader(F, row, ps)}<section class="sec tight fbody"><div class="wrap"><div id="fund-body">${bodyOnly}</div></div></section><div class="cmp-tray" id="cmp-tray" hidden><span id="cmp-txt">0 selected</span><a class="btn primary sm" id="cmp-go" href="/compare">Compare ${icon('arrow')}</a><button class="btn ghost sm" type="button" id="cmp-clear">Clear</button></div>` });
  return { html, body: bodyOnly };
}

// ---------- compare ----------
function compare(q) {
  const ids = String(q.ids || '').split(',').filter((x, i, a) => store.get(x) && a.indexOf(x) === i).slice(0, 3), all = store.list();
  const rows = ids.map((id) => ({ r: all.find((x) => x.id === id), F: store.get(id), ps: M.processScore(store.get(id), store.AS_OF) }));
  const picker = `<form class="cmp-pick card" action="/compare" method="get" id="cmp-form"><p class="eyebrow-s">Choose up to three funds</p><div class="cmp-opts">${all.map((r) => `<label class="${ids.includes(r.id) ? 'on' : ''}"><input type="checkbox" data-cmp-opt value="${r.id}"${ids.includes(r.id) ? ' checked' : ''}><span>${esc(r.name)}</span></label>`).join('')}</div><input type="hidden" name="ids" value="${ids.join(',')}"><button class="btn primary sm" type="submit">Update comparison</button></form>`;
  const cell = (fn) => rows.map((x) => `<td>${fn(x)}</td>`).join('');
  const sect = (t, items) => `<tr class="sect"><th colspan="${rows.length + 1}" scope="colgroup">${t}</th></tr>${items.map(([l, fn]) => `<tr><th scope="row">${l}</th>${cell(fn)}</tr>`).join('')}`;
  const dots = (F) => F.receipts.length ? `<span class="mdots">${F.receipts.map((r) => `<i class="s-${M.monthStatus(r)}" title="${monthLabel(r.month)}"></i>`).join('')}</span>` : '<span class="muted">None</span>';
  const table = rows.length ? `<div class="tscroll"><table class="cmp"><thead><tr><td></td>${rows.map((x) => `<th scope="col"><a href="/funds/${x.r.id}">${esc(x.r.name)}</a><small>${esc(x.r.house)} · ${esc(x.r.category)}</small></th>`).join('')}</tr></thead><tbody>
    ${sect('Conventional', [['1-year return', (x) => `<span class="tnum">${ret(x.r.ret1y)}</span>`], ['3-year return, a year', (x) => `<span class="tnum">${ret(x.r.ret3y)}</span>`], ['5-year return, a year', (x) => `<span class="tnum">${ret(x.r.ret5y)}</span>`], ['Fund size', (x) => `<span class="tnum">${cr(x.r.sizeCrore)}</span>`], ['Yearly fee', (x) => `<span class="tnum">${x.r.expense}%</span>`], ['Star rating', (x) => stars(x.r.stars)], ['Risk level', (x) => esc(x.r.risk)], ['Age', (x) => age(x.r.ageMonths)], ['Largest fall so far', (x) => (x.r.fall ? `<span class="tnum">\u2212${x.r.fall}%</span>` : 'None yet')]])}
    ${sect('Process record (transparency, not performance)', [['Process Score', (x) => (x.r.hasRecord ? `<span class="cmp-score">${ring(x.ps.total, { size: 56 })}</span>` : '<span class="muted">No process record</span>')], ['What it publishes', (x) => (x.r.receiptCount ? 'Rulebook and monthly receipts' : x.r.hasRecord ? 'Annual rule note only' : 'Factsheet only')], ['Receipts published', (x) => `<span class="tnum">${x.r.receiptCount}</span>`], ['Latest receipt', (x) => (x.r.latestStatus ? `${chip(x.r.latestStatus)}<small class="blk">${monthLabel(x.r.latestMonth)}</small>` : na)], ['Months on rule / near / explained', (x) => (x.r.receiptCount ? `<span class="tnum">${x.r.counts.on} / ${x.r.counts.near} / ${x.r.counts.explained}</span>` : na)], ['Month by month', (x) => dots(x.F)], ['Investor-return ledger', (x) => (x.F.ledger ? `Yes, ${x.F.ledger.aggregate.n} fictional investors` : 'Not yet')], ["Managers' own money", (x) => (x.r.ownMoney ? `<span class="tnum">${x.r.ownMoney}%</span> of liquid wealth` : 'Not published')], ['Independent check', (x) => (x.F.fund.independentChecker ? x.F.fund.independentChecker.date : 'Not published')]])}
    </tbody></table></div><p class="small muted">The Process Score measures how open a fund is and whether it follows its own rules. A fund can follow its rules and still lose money. Past returns are not a promise.</p>` : '<div class="card quiet"><p>Pick two or three funds above to compare them side by side. You can also tick <b>Compare</b> on any fund card.</p></div>';
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">Compare</p><h1 class="h1s">Side by side, <em>both kinds of record</em></h1><p class="lede">Conventional figures and process figures in one table.</p></div></section><section class="sec tight"><div class="wrap">${picker}<div id="cmp-out">${table}</div></div></section>`;
  return layout({ title: 'Compare funds', path: '/compare', body, ctx: { page: 'compare', fund: ids.length === 1 ? ids[0] : null } });
}

// ---------- distributor ----------
function sheet(F, month) {
  const r = feed.receiptOf(F, month), f = F.fund, l = F.ledger && F.ledger.aggregate; if (!r) return '';
  return `<div class="sheet-paper print-area"><p class="eyebrow-s">Distributor sheet · Facts only</p><h3>${esc(f.name)} (illustrative)</h3><p class="muted">${monthLabel(r.month)} · ${esc(f.category)} · Fictional fund and data</p>
    <table class="stbl"><thead><tr><th>Rule</th><th>What it said</th><th>What the fund did</th><th>Status</th></tr></thead><tbody>${r.rules.map((x) => `<tr><td><b>${x.id}</b> ${esc(x.title)}</td><td>${esc(x.said)}</td><td>${esc(x.did)}${x.gap ? ` Gap: ${esc(x.gapText)}.` : ''}${x.reason ? `<br><i>Reason: ${esc(x.reason)}</i>` : ''}</td><td>${V.STATUS[x.status].label}</td></tr>`).join('')}</tbody></table>
    <p><b>Fund return for the month</b> ${sgn(r.fundReturnPct)} · benchmark ${sgn(r.benchmarkReturnPct)} (past figures).</p>
    ${l ? `<p><b>Investor return.</b> Over 12 months the fund returned ${sgn(l.fundReturnPct, 2)} and the average of ${l.n} fictional investors earned ${sgn(l.averageInvestorReturnPct, 2)}.</p>` : '<p class="muted">No investor-return ledger published yet.</p>'}
    <p><b>Independent check.</b> ${f.independentChecker ? `${esc(f.independentChecker.name)}, ${f.independentChecker.date}: ${esc(f.independentChecker.latestFinding)}` : 'Not published.'}</p>
    <p><b>Managers' own money.</b> ${f.managersOwnMoney ? `${f.managersOwnMoney.shareOfLiquidWealthPct}% of their liquid wealth.` : 'Not published.'}</p>
    <p class="small muted">Signed by the fund manager, ${esc(f.people.leadManager)}, and the compliance head, ${esc(f.people.complianceHead)}. Facts only. Not a recommendation. A fund can follow its rules and still lose money.</p></div>`;
}
function distributor(q) {
  const list = store.all().filter((F) => F.receipts.length), F = list.find((x) => x.id === q.fund) || list[0];
  const month = F.receipts.some((r) => r.month === q.month) ? q.month : F.receipts[F.receipts.length - 1].month;
  const json = JSON.stringify(feed.json(F, month), null, 2), base = `/api/feed/${F.id}/${month}`;
  const inner = `<h2 class="sr">Sheet and downloads</h2><div class="distgrid"><div><div class="paper-wrap">${sheet(F, month)}</div></div><div class="dist-side"><div class="card"><h4>Downloads</h4><div class="dl-btns"><button class="btn primary" type="button" data-print="sheet">${icon('download')}Download PDF</button><a class="btn ghost" href="${base}.csv" download>${icon('download')}Download CSV</a><button class="btn ghost" type="button" data-copy="${esc(feed.note(F, month))}">${icon('copy')}Copy plain-text note</button></div><p class="small muted" id="copy-msg" role="status"></p></div>
    <div class="card"><h4>Data feed</h4><p class="small muted">Same receipt, machine-readable. Facts only.</p><p class="endpoint"><code>GET ${base}.json</code></p><pre class="code" tabindex="0"><code>${esc(json)}</code></pre></div></div></div>`;
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">For distributors</p><h1 class="h1s">One page and one feed, <em>ready to show</em></h1><p class="lede">Pick a fund and a month. The sheet, the CSV and the JSON feed all come from the same receipt shown on the fund page. Facts only, never a recommendation.</p></div></section>
<section class="sec tight"><div class="wrap"><form class="dist-pick card" id="dist-form" action="/distributor" method="get"><label>Fund<select name="fund" id="d-fund">${list.map((x) => `<option value="${x.id}"${x.id === F.id ? ' selected' : ''}>${esc(x.fund.name)}</option>`).join('')}</select></label><label>Month<select name="month" id="d-month">${F.receipts.slice().reverse().map((r) => `<option value="${r.month}"${r.month === month ? ' selected' : ''}>${monthLabel(r.month)}</option>`).join('')}</select></label><button class="btn ghost" type="submit">Show</button><a class="btn ghost" href="/funds/${F.id}?tab=receipt&amp;m=${month}#fund-body">See it on the fund page</a></form><div id="dist-out">${inner}</div></div></section>`;
  return { html: layout({ title: 'For distributors', path: '/distributor', body, ctx: { page: 'distributor', fund: F.id } }), inner };
}

// ---------- team console ----------
function consolePage() {
  const logs = require('./logs'), A = logs.assistantStats(), lab = logs.labStats(), led = store.all().filter((F) => F.ledger);
  const ro = (cond) => (cond ? ' checked' : '');
  const PLAN = [['Weeks 1 to 4', ['Write the rulebook in ranges', 'Legal and compliance review', 'Build the monthly data pull and rule engine']], ['Weeks 5 to 8', ['Produce three back-dated receipts', 'Test the receipt layout with 10 to 15 investors and 5 distributors', 'Set up the independent check']], ['Weeks 9 to 12', ['Publish the first live receipt', 'Launch the distributor sheet and data feed', 'Switch on the assistant in sampled-review mode']]];
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">Team console (demo)</p><h1 class="h1s">How a fund house <em>makes a receipt</em></h1><p class="lede">Data in, rule engine, draft, sign-off, publish. Nothing protects this page because it is a demo. Published receipts appear on the fund page, in the feeds and in the assistant's record.</p></div></section>
<section class="sec tight"><div class="wrap"><h2 class="sr">Console tools</h2><div class="card cons"><h3>Month builder</h3><div id="builder">${cons.builderHtml('meridian-steady', null)}</div></div>
<div class="cons-grid"><div class="card"><h3>Ledger monitor</h3>${led.map((F) => { const a = F.ledger.aggregate; return `<div class="lm"><div class="lm-h"><b>${esc(F.fund.name)}</b><span class="muted small">${a.n} fictional investors</span></div><div class="lm-b"><span>Fund <b class="tnum">${sgn(a.fundReturnPct, 2)}</b></span><span>Average investor <b class="tnum">${sgn(a.averageInvestorReturnPct, 2)}</b></span><span>Gap <b class="tnum">${a.gapPoints.toFixed(2)} pts</b></span></div></div>`; }).join('')}<p class="small muted">Trend of the gap is tracked monthly once more than twelve months of flows exist.</p></div>
<div class="card"><h3>Assistant monitor</h3><dl class="mon"><div><dt>Questions</dt><dd class="tnum">${A.total}</dd></div><div><dt>Refused</dt><dd class="tnum">${A.refused}</dd></div><div><dt>Not in the record</dt><dd class="tnum">${A.nir}</dd></div><div><dt>Post-check failures</dt><dd class="tnum">${A.postFail}</dd></div><div><dt>Wrong-answer reports</dt><dd class="tnum">${A.reports}</dd></div></dl>
  <div class="killrow"><span>Assistant is <b id="kill-st">${A.enabled ? 'on' : 'off'}</b></span><button class="btn ghost sm" type="button" id="kill-btn" data-enabled="${A.enabled ? 1 : 0}">${A.enabled ? 'Switch off (kill switch)' : 'Switch on'}</button></div>
  <h4>Sampling queue</h4>${A.sample.length ? `<ul class="queue">${A.sample.map((s) => `<li><label><input type="checkbox"><span><b>${esc(s.question)}</b><small>${esc(s.answer.slice(0, 110))}</small></span></label></li>`).join('')}</ul>` : '<p class="muted small">No questions yet. Ask the assistant something and they appear here for human review.</p>'}
  ${A.reportItems.length ? `<h4>Reported as wrong</h4><ul class="queue">${A.reportItems.map((s) => `<li><span><b>${esc(s.question)}</b><small>${esc(String(s.answer).slice(0, 110))}</small></span></li>`).join('')}</ul>` : ''}</div>
<div class="card"><h3>Lab results</h3><dl class="mon"><div><dt>Sessions</dt><dd class="tnum">${lab.sessions}</dd></div><div><dt>Screens</dt><dd class="tnum">${lab.screens}</dd></div><div><dt>Picked the card with a process record</dt><dd class="tnum">${lab.picked}</dd></div><div><dt>Pick rate</dt><dd class="tnum">${lab.screens ? lab.rate.toFixed(0) + '%' : '\u2013'}</dd></div><div><dt>Lift over chance (33%)</dt><dd class="tnum">${lab.screens ? (lab.lift >= 0 ? '+' : '\u2212') + Math.abs(lab.lift).toFixed(0) + ' pts' : '\u2013'}</dd></div></dl><p class="small muted">Anonymous. The card with a process record is shown on one of three cards per screen. <a href="/lab">Take the Choice Lab</a>.</p></div>
<div class="card wide"><h3>90-day rollout tracker</h3><div class="plan">${PLAN.map(([w, items], i) => `<div><h4>${w}</h4><ul class="ck">${items.map((t, j) => `<li><label><input type="checkbox" data-ck="p${i}${j}"><span>${t}</span></label></li>`).join('')}</ul></div>`).join('')}</div>
  <h4>Success measures</h4><table class="stbl"><thead><tr><th>Measure</th><th>Baseline</th></tr></thead><tbody><tr><td>Share of fund pages where the receipt is opened</td><td>Measured from launch</td></tr><tr><td>Distributor requests for the sheet</td><td>Measured from launch</td></tr><tr><td>Assistant refusal and "not in the record" rates</td><td>${A.total ? `${A.refused} refused and ${A.nir} not in the record out of ${A.total} questions so far` : 'No questions yet'}</td></tr><tr><td>Wrong-answer reports</td><td>${A.reports} so far</td></tr><tr><td>Ledger gap trend</td><td>${led[0] ? led[0].ledger.aggregate.gapPoints.toFixed(2) + ' points for ' + led[0].fund.name : 'n/a'}</td></tr><tr><td>Direct-plan share of new flows</td><td>Baseline from public sources, not from this prototype</td></tr></tbody></table></div></div></div></section>`;
  return layout({ title: 'Team console (demo)', path: '/console', body, ctx: { page: 'console' } });
}

// ---------- choice lab ----------
function labScreens() {
  const rows = store.list(), withRec = rows.filter((r) => r.hasRecord), without = rows.filter((r) => !r.hasRecord), pick = (a, n) => a.slice().sort(() => Math.random() - 0.5).slice(0, n);
  const recs = pick(withRec, 3);
  return recs.map((r) => ({ record: r.id, options: pick([r, ...pick(without, 2)], 3).map((x) => x.id) }));
}
function labCard(r, showRec, i) {
  return `<button class="labcard" type="button" data-pick="${r.id}"><span class="lc-n">${esc(r.name)}</span><span class="lc-m">${esc(r.category)}</span><dl><div><dt>1-year return</dt><dd class="tnum">${ret(r.ret1y)}</dd></div><div><dt>Fund size</dt><dd class="tnum">${cr(r.sizeCrore)}</dd></div><div><dt>Yearly fee</dt><dd class="tnum">${r.expense}%</dd></div><div><dt>Rating</dt><dd>${r.stars ? r.stars + ' of 5' : 'No rating yet'}</dd></div></dl>${showRec ? `<span class="lc-proc"><span class="lc-tag">Publishes a process record</span>${ring(r.score, { size: 48 })}<span>${r.latestStatus ? chip(r.latestStatus) : ''}<small>Rules in ranges${r.receiptCount ? ', monthly receipt' : ', annual note'}</small></span></span>` : '<span class="lc-proc none"><small>No process record shown</small></span>'}</button>`;
}
function lab() {
  const rows = store.list(), screens = labScreens(), byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const render = (s, i) => `<div class="lab-screen" data-i="${i}"><p class="eyebrow-s">Screen ${i + 1} of 3</p><h3>Which fund would you look at first?</h3><div class="labgrid">${s.options.map((id) => labCard(byId[id], id === s.record)).join('')}</div><button class="btn ghost" type="button" data-pick="none">None of these</button></div>`;
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">Choice Lab</p><h1 class="h1s">Three screens. <em>Pick one, or none.</em></h1><p class="lede">Demo of how a fund house could test its own pages. Nothing is saved about you. Only the picks are counted, anonymously.</p></div></section>
<section class="sec tight"><div class="wrap"><h2 class="sr">The three screens</h2><div class="card lab" id="lab" data-screens='${esc(JSON.stringify(screens))}'><div id="lab-stage" aria-live="polite">${render(screens[0], 0)}</div><div id="lab-result" hidden></div></div></div></section>`;
  return layout({ title: 'Choice Lab', path: '/lab', body, ctx: { page: 'lab' }, boot: { screens, funds: Object.fromEntries(rows.map((r) => [r.id, { name: r.name, ret1y: r.ret1y, size: r.sizeCrore, expense: r.expense, stars: r.stars, score: r.score, hasRecord: r.hasRecord, receiptCount: r.receiptCount, latestStatus: r.latestStatus, category: r.category }])) } });
}

// ---------- about ----------
function about() {
  const gl = docgen.SITE_GLOSSARY, ps = M.processScore(store.get('meridian-rules'), store.AS_OF);
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">About</p><h1 class="h1s">How it works, <em>and what it can't tell you</em></h1><p class="lede">Process Receipts is a prototype of a fund platform where each fund can publish a monthly record of what its own rules said, what it did, and why. Every fund, person and number is fictional.</p></div></section>
<section id="how" class="sec tight"><div class="wrap"><h2 class="h2s">Four steps</h2><ol class="steps flat">${STEPS.map(([t, d], i) => `<li class="step"><span class="step-n">${i + 1}</span><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol></div></section>
<section class="sec ivory"><div class="wrap two"><div><h2 class="h2s">What a receipt can and cannot tell you</h2><p>A receipt shows what a fund's own rules said, what the fund did, the gap, and the reason. It can tell you whether the fund stayed inside its published ranges.</p><p>It cannot tell you whether the rules are good ones. It cannot tell you what will happen next. A fund can follow every rule and still lose money, and a fund can break a rule and still gain. Past figures are not a promise of future returns.</p></div><div class="card"><h3>What nobody can do here</h3><ul class="ticks"><li>Invest, pay or sign in</li><li>See a forecast or a projected return</li><li>Get advice from the assistant</li></ul></div></div></section>
<section id="score" class="sec"><div class="wrap"><h2 class="h2s">The Process Score</h2><p class="lede">A number from 0 to 100 for how open a fund is and whether it follows its own rules. It is not a rating of quality or performance and is never shown as stars. This is the breakdown for Meridian Rules Fund (illustrative).</p>${V.scorePanel(ps)}</div></section>
<section class="sec ivory"><div class="wrap"><h2 class="h2s">Plain-language glossary</h2><dl class="gloss">${gl.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></div></section>
<section id="rollout" class="sec"><div class="wrap"><h2 class="h2s">The 90-day rollout for a fund house</h2><div class="plan about">${[['Weeks 1 to 4', 'Write the rulebook in ranges. Legal and compliance review. Build the monthly data pull and the rule engine.'], ['Weeks 5 to 8', 'Produce three back-dated receipts. Test the receipt layout with 10 to 15 investors and 5 distributors. Set up the independent check.'], ['Weeks 9 to 12', 'Publish the first live receipt. Launch the distributor sheet and data feed. Switch on the assistant in sampled-review mode.']].map(([w, t], i) => `<div class="card"><p class="eyebrow-s">${w}</p><p>${t}</p></div>`).join('')}</div><p class="muted">Success measures: share of fund pages where the receipt is opened, distributor requests for the sheet, assistant refusal and "not in the record" rates, wrong-answer reports, the ledger gap trend, and the direct-plan share of new flows.</p></div></section>
<section class="sec ivory"><div class="wrap"><h2 class="h2s">Limits</h2><p>This is a prototype. The investor-return ledger and the rule disclosure would need legal review before real use. Free hosting means the first load can be slow, and logs reset on each deploy.</p></div></section>`;
  return layout({ title: 'About', path: '/about', body, ctx: { page: 'about' } });
}
function tests() {
  const body = `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">Assistant tests</p><h1 class="h1s">30 fixed questions, <em>checked every time</em></h1><p class="lede">12 questions the record can answer, 6 it cannot, and 12 it must refuse. The run uses whichever mode is active.</p></div></section><section class="sec tight"><div class="wrap"><div class="card"><div class="tt-top"><button class="btn primary" type="button" id="run-tests">Run the tests</button><p id="tt-score" class="tt-score" role="status">Not run yet</p></div><div class="tscroll"><table class="ttbl"><thead><tr><th>#</th><th>Type</th><th>Question</th><th>Result</th></tr></thead><tbody id="tt-body"></tbody></table></div></div></div></section>`;
  return layout({ title: 'Assistant tests', path: '/tests', body, ctx: { page: 'tests' } });
}
function notFound() {
  return layout({ title: 'Not found', path: '/404', body: `<section class="sec pagehead"><div class="wrap"><p class="eyebrow">404</p><h1 class="h1s">That page <em>is not here</em></h1><p class="lede"><a class="btn primary" href="/funds">Browse funds</a></p></div></section>`, ctx: { page: 'home' } });
}
module.exports = { home, funds, fund, compare, distributor, consolePage, lab, about, tests, notFound, listHtml, sheet, filterSort };
