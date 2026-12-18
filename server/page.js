// Server-side render of the whole page, so the first paint is real content (no "Loading..." state).
const fs = require('fs'), path = require('path');
const V = require('../shared/views');
const M = require('../shared/metrics');
const corpus = require('./corpus');
const { monthLabel } = require('../shared/rules');
const DATA = path.join(__dirname, '..', 'data');
const J = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const { esc, icon, count, sgn } = V;

function loadData() {
  const ledger = J('ledger.json');
  return { fund: J('fund.json'), rulebook: J('rulebook.json'), receipts: J('receipts.json').receipts, returns: J('returns.json').months, survey: J('survey.json'), ledger: { ...ledger, investors: undefined, investorCount: ledger.investors.length }, docs: corpus.publicDocs() };
}

const stepArt = [
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="8" y="26" width="104" height="8" rx="4" fill="#E7E4DC"/><rect x="34" y="26" width="56" height="8" rx="4" fill="#2DD4A7"/><circle cx="62" cy="30" r="8" fill="#fff" stroke="#0B1020" stroke-width="1.5"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="22" y="4" width="76" height="48" rx="6" fill="#fff" stroke="#0B1020" stroke-width="1.5"/><path d="M32 18h24M32 28h24M32 38h24" stroke="#0B1020" stroke-width="1.5" stroke-linecap="round"/><circle cx="82" cy="18" r="4" fill="#2DD4A7"/><circle cx="82" cy="28" r="4" fill="#F5B544"/><circle cx="82" cy="38" r="4" fill="#6C7BFF"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="26" y="10" width="26" height="40" rx="4" fill="#2DD4A7"/><rect x="68" y="30" width="26" height="20" rx="4" fill="#6C7BFF"/><path d="M52 8h16" stroke="#0B1020" stroke-width="1.5" stroke-dasharray="3 3"/></svg>',
  '<svg viewBox="0 0 120 56" aria-hidden="true"><rect x="12" y="6" width="68" height="22" rx="10" fill="#fff" stroke="#0B1020" stroke-width="1.5"/><rect x="40" y="32" width="68" height="18" rx="9" fill="#0B1020"/><path d="M24 17h40" stroke="#0B1020" stroke-width="1.5" stroke-linecap="round"/><path d="M54 41h40" stroke="#2DD4A7" stroke-width="1.5" stroke-linecap="round"/></svg>',
];

function render(cfg) {
  const D = loadData(), l = V.latest(D), a = D.ledger.aggregate, f = D.fund, on = M.monthsOnRule(D.receipts), n = D.receipts.length, gaps = M.explainedGapCount(D.receipts);
  const S = D.survey, p7 = S.lastFundReason.find((x) => x.label === 'Understood its approach').pct, p30 = S.lastFundReason[0].pct;
  const RIBBON = 'Illustrative prototype. Fictional fund and data. Not investment advice. You cannot invest here.';
  const months = D.receipts.map((r) => `<option value="${r.month}">${monthLabel(r.month)}</option>`).join('');
  const nav = [['#how', 'How it works'], ['#fund-receipt', 'The receipt'], ['#fund-ledger', 'Investor return'], ['#evidence', 'Evidence'], ['#ask', 'Ask the record'], ['#distributors', 'For distributors']];
  const faq = [
    ['Is this a real fund?', 'No. The fund, the people, the firms and every number are made up. This is a prototype that shows a method. Nothing here can be bought, and there is no sign-in or payment.'],
    ['How are rules disclosed without giving away the strategy?', 'Rules are published as ranges. They say what the fund will not do, such as holding more than 8% in one stock. They do not say how it picks stocks. The receipt shows whether the fund stayed inside its ranges, not what it bought. Some detail is held back on purpose. How much to disclose would need legal review before real use.'],
    ['What happens if the fund breaks a rule?', 'It shows on that month\'s receipt as a gap, with a plain written reason, and counts against the process score. An independent firm checks the receipts against the fund\'s records. If the fund trails its category by more than 5 points over 12 months, rule R5 requires a public review.'],
    ['How is investor return different from fund return?', 'Fund return chains each month\'s result and ignores when money moved. Investor return counts when you added or took out money. If you add money just before a fall, your return is lower than the fund\'s. The ledger shows both side by side.'],
    ['Can the AI give advice?', 'No. It answers only from the fund\'s published documents, shows the source for every answer, and says "That is not in the record" when it does not know. It refuses to advise, forecast, compare funds, or discuss your own money. Without an API key it runs in demo mode and simply returns the closest passage.'],
    ['Who is responsible for the answers?', `The fund manager, ${f.people.leadManager}, is responsible for the documents the assistant reads. Contact: ${f.people.assistantContact} (fictional). Any answer can be reported as wrong, and the report is logged for review.`],
  ];
  const ic = f.independentChecker, own = f.managersOwnMoney.shareOfLiquidWealthPct;
  const body = `
<div class="ribbon" role="note">${RIBBON}</div>
<header class="nav" id="nav"><div class="wrap navin"><a class="brand" href="#top" aria-label="Process Receipts, home"><span class="logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0B1020" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/></svg></span><span class="wm">Process Receipts</span></a>
  <nav class="navlinks" aria-label="Main">${nav.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</nav>
  <a class="btn primary sm navcta" href="#fund-receipt">Read this month's receipt</a>
  <button class="menubtn" id="menubtn" type="button" aria-expanded="false" aria-controls="mobmenu" aria-label="Open menu">${icon('menu')}</button></div>
  <div class="mobmenu" id="mobmenu" hidden><nav aria-label="Mobile">${nav.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}<a class="btn primary" href="#fund-receipt">Read this month's receipt</a></nav></div></header>
<main id="main">
<section id="top" class="hero"><div class="mesh" aria-hidden="true"></div><div class="wrap">
  <div class="herocard"><div class="hc-copy"><p class="chip-eyebrow"><span class="live-dot"></span>${esc(f.name)}</p>
    <h1><span class="nb">Don't trust us.</span> <em class="nb">Check us.</em></h1><p class="hero-sub">A new fund has no long record. So every month it publishes a receipt: what its own rules said, what it did, and why.</p>
    <div class="hero-cta"><a class="btn primary lg" href="#fund-receipt">See this month's receipt ${icon('arrow')}</a><a class="btn glass lg" href="#ask">Ask the record</a></div>
    <p class="hero-note">${n} months published. Rules are ranges. Every gap has a written reason.</p></div>
    <div class="hc-device"><div class="device" aria-label="The live receipt for ${monthLabel(l.month)}"><div class="dv-bar"><i></i><i></i><i></i><span>Process receipt · ${monthLabel(l.month)}</span></div><div class="dv-body">${V.receiptDoc(D, l.month, { pulse: true, compact: true })}</div></div></div></div>
  <ul class="strip" aria-label="Record at a glance"><li><b class="tnum">${count(n)}</b><span>receipts published</span></li><li><b class="tnum">${count(on)} <small>of ${n}</small></b><span>months fully on rule</span></li><li><b class="tnum">${count(gaps)}</b><span>gaps, all explained in writing</span></li><li><b class="tnum">${count(own, 0, '%')}</b><span>Managers' own money, as a share of their liquid wealth</span></li></ul>
  <p class="strip-note">All figures are fictional.</p></div></section>

<section id="problem" class="sec ivory"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">The problem</p><h2>Investors can't see <em>how a new fund thinks.</em></h2></div>
  <div class="trio"><article class="bigstat reveal"><p class="num tnum">${count(p7, 0, '%')}</p><p>chose their last fund because they understood its approach.</p></article><article class="bigstat reveal"><p class="num tnum">${count(p30, 0, '%')}</p><p>chose on recent returns.</p></article><article class="bigstat reveal"><p class="num tnum">${count(2, 0, '%')}</p><p>found a three-year record the most convincing proof.</p></article></div>
  <p class="foot-note">${esc(S.label)}.</p></div></section>

<section id="how" class="sec"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">How it works</p><h2>Four steps from a promise <em>to proof</em></h2></div>
  <ol class="steps">${[['Rules in ranges', 'Five public rules, written as allowed ranges, with the reason for each.'], ['Monthly receipt', 'Each month: what each rule said, what the fund did, the gap, and why.'], ['Investor-return ledger', 'Fund return next to what investors actually earned.'], ['Ask the record', 'An assistant that answers only from the published documents.']].map(([t, d], i) => `<li class="step reveal"><span class="step-n">${i + 1}</span><div class="step-art">${stepArt[i]}</div><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol></div></section>

${V.fundSection(D)}
${V.evidence(D)}

<section id="ask" class="sec ivory"><div class="wrap askgrid"><div class="ask-copy reveal"><p class="eyebrow">Ask the record</p><h2>An assistant that can only <em>read the record</em></h2><p class="lede">Ask about a rule or a month. It answers from the published documents and shows you the passage.</p>
  <ul class="guards">${[['source', 'Only the published record', 'Fixed set of fund documents. No web, no outside knowledge.'], ['check', 'Every answer shows its source', 'Click a source to read the exact passage.'], ['info', 'Says "not in the record"', 'When the documents do not cover it, it says so.'], ['ban', 'Never advises, forecasts or compares', 'No buy or sell advice, no forecasts, no comparison with other funds.']].map(([i, t, d]) => `<li><span class="gi">${icon(i)}</span><div><b>${t}</b><p>${d}</p></div></li>`).join('')}</ul></div>
  <div class="chatcard reveal" id="chatcard"><div class="cc-top"><div class="seg sm" role="radiogroup" aria-label="Who is asking"><label><input type="radio" name="who" value="investor" checked><span>I'm an investor</span></label><label><input type="radio" name="who" value="distributor"><span>I'm a distributor</span></label></div><span class="badge" id="modebadge">${cfg.enabled ? (cfg.aiMode ? 'AI mode' : 'Demo mode') : 'Assistant off'}</span></div>
    <div id="chat" class="chat" role="log" aria-live="polite" aria-label="Conversation"><div class="msg bot"><span class="who">Assistant</span><p>${cfg.enabled ? 'Ask me about the rules or any month\'s receipt. I answer only from the published record.' : 'The assistant is switched off. The documents below are still available.'}</p></div></div>
    <div class="sugg" id="sugg">${['Did the fund follow its rules in March?', 'What happened in the fall?', 'What is rule R2?'].map((q) => `<button class="sq" type="button" data-q="${esc(q)}"${cfg.enabled ? '' : ' disabled'}>${esc(q)}</button>`).join('')}</div>
    <form id="askform" class="askform"><label class="sr" for="q">Your question</label><input id="q" maxlength="500" autocomplete="off" placeholder="Ask about a rule or a month"${cfg.enabled ? '' : ' disabled'}><button class="btn primary send" id="send" aria-label="Ask"${cfg.enabled ? '' : ' disabled'}>${icon('send')}</button></form>
    <p class="cc-foot">Answers are produced by an AI assistant from published documents. The fund manager is responsible for the documents. Contact: ${esc(f.people.assistantContact)} (fictional). Please do not type personal details.</p></div></div>
  <div class="wrap"><details class="card docs reveal"><summary>The documents the assistant reads</summary><div class="doclist">${D.docs.map((d) => `<div><b>${esc(d.title)}</b><p>${d.sections.map((s) => `<button class="src" type="button" data-src="${s.id}">${esc(s.section)}</button>`).join('')}</p></div>`).join('')}</div></details></div></section>

<section id="distributors" class="sec"><div class="wrap distgrid"><div class="reveal"><p class="eyebrow">For distributors</p><h2>One page of facts <em>for your clients</em></h2><p class="lede">What the fund said it would do, what it did, the gaps and reasons, and the ledger line. Facts only. It never says buy.</p>
  <div class="field"><label for="smonth">Month</label><select id="smonth">${months}</select></div>
  <div class="btnrow"><button class="btn primary" type="button" data-print="sheet">${icon('download')}Download PDF</button><a class="btn ghost" href="/api/feed.csv" download>${icon('download')}Download CSV</a><button class="btn ghost" type="button" id="copy">${icon('copy')}Copy plain-text client note</button></div><p class="small muted" id="copied" role="status"></p>
  <p class="eyebrow-s mt">JSON data feed · preview</p><pre class="code" id="jsonprev" tabindex="0">${esc(V.jsonPreview(D, l.month))}</pre><p class="small"><a href="/api/feed.json" download>Download the full JSON feed</a></p></div>
  <div class="paper reveal" id="sheet">${V.sheetHtml(D, l.month)}</div></div></section>

<section id="trust" class="sec ivory"><div class="wrap"><div class="sec-h reveal"><p class="eyebrow">Trust</p><h2>Three things you can <em>check</em></h2></div>
  <div class="trio3"><article class="card tcard reveal"><span class="gi">${icon('shield')}</span><h3>Independent check</h3><p><b>${esc(ic.name)}</b></p><p class="muted">Latest finding, ${ic.date}: ${esc(ic.latestFinding)}</p></article>
  <article class="card tcard reveal"><span class="gi">${icon('person')}</span><h3>Skin in the game</h3><p class="muted">${esc(f.managersOwnMoney.note)}</p><div class="own" role="img" aria-label="${own}% of their liquid wealth"><span class="own-f draw-w" style="width:${own}%"></span></div><p class="small muted tnum">${own}% of liquid wealth</p></article>
  <article class="card tcard reveal"><span class="gi">${icon('clock')}</span><h3>Every rule change is dated</h3><ol class="mini">${D.rulebook.changeLog.map((c) => `<li><b>${c.effective}</b> · ${c.rule}: ${esc(c.new)}<br><span class="small muted">Published ${c.published}</span></li>`).join('')}</ol></article></div>
  <h2 class="faqh reveal" id="faq">Questions, <em>answered plainly</em></h2><div class="faq reveal">${faq.map(([q, a_]) => `<details><summary>${esc(q)}</summary><p>${esc(a_)}</p></details>`).join('')}</div></div></section>
</main>
<footer class="footer"><div class="wrap"><div class="fgrid"><div><p class="brand"><span class="logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0B1020" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/></svg></span><span class="wm">Process Receipts</span></p><p class="muted2">Prototype built for a case competition.</p></div>
  <div><p class="eyebrow-s">Disclosures</p><p class="muted2">${RIBBON} ${esc(f.name)}, its managers, its independent checker and every number on this page are fictional. Past figures are not a promise of future returns. The investor-return ledger and the rule disclosure would need legal review before real use. No data about you is collected: no sign-in, no cookies, no analytics.</p></div>
  <div><p class="eyebrow-s">Links</p><p><a href="https://github.com/rishabduble12345-ctrl/process-receipts#readme">README</a><br><a href="/tests">Assistant test page</a></p></div></div><p class="ribbon-f">${RIBBON}</p></div></footer>
<aside id="drawer" class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title" hidden><div class="dr-in"><button class="dr-x" type="button" id="dr-x" aria-label="Close">${icon('close')}</button><p class="eyebrow-s">Source passage</p><h3 id="dr-title"></h3><p id="dr-text" class="dr-text"></p><p class="small muted" id="dr-id"></p></div></aside><div id="scrim" class="scrim" hidden></div>`;
  const json = JSON.stringify({ D, cfg }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Process Receipts · Meridian Rules Fund (illustrative)</title>
<meta name="description" content="Illustrative prototype: a fictional fund shows, month by month, that it follows its own rules, in a record anyone can check."><meta name="theme-color" content="#0B1020">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232DD4A7'/%3E%3Cpath d='M9 7h14v18l-3.5-2-3.5 2-3.5-2L9 25z' fill='none' stroke='%230B1020' stroke-width='2'/%3E%3C/svg%3E">
<link rel="preload" href="/fonts/inter/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/serif/instrument-serif-latin-400-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css"><script src="/boot.js"></script></head><body><a class="skip" href="#main">Skip to content</a>${body}
<script type="application/json" id="boot-data">${json}</script><script src="/shared/rules.js"></script><script src="/shared/ledger.js"></script><script src="/shared/metrics.js"></script><script src="/shared/views.js"></script><script src="/app.js" defer></script></body></html>`;
}
module.exports = { render, loadData };
