// Page shell shared by every route: ribbon, nav, footer, the Ask-the-record dock and the source drawer.
const V = require('../shared/views'), store = require('./store');
const { esc, icon } = V;
const RIBBON = 'Illustrative prototype. Fictional funds and data. Not investment advice. You cannot invest here.';
const NAV = [['/funds', 'Funds'], ['/compare', 'Compare'], ['/about#how', 'How it works'], ['/distributor', 'Distributors'], ['/console', 'Team console']];
const GUARDS = [['source', 'Answers only from the published record'], ['receipt', 'Every answer shows its source'], ['info', 'Says "not in the record" when it does not know'], ['ban', 'Never advises, forecasts or compares']];
const MODES = [['investor', 'Investor'], ['distributor', 'Distributor'], ['analyst', 'Analyst']];
const RESP = (contact) => `Answers are produced by an AI assistant from published documents. The fund manager is responsible for the documents. Contact: ${esc(contact)} (fictional).`;

function guards() { return `<ul class="guards">${GUARDS.map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join('')}</ul>`; }
function chatShell(ctx, o = {}) {
  const F = ctx.fund ? store.get(ctx.fund) : null, contact = F ? F.fund.people.assistantContact : 'Meera Iyer, Investor Information Officer';
  const sg = require('./guard').suggest('', { page: ctx.page, fund: ctx.fund, hasRecord: F ? store.hasRecord(F) : undefined });
  const more = F ? (store.hasRecord(F) ? ['Did the fund follow its rules in the latest month?', 'What happened in the largest fall?'] : ['What does this fund publish?', 'What are the fees?']) : ['What is rule R2?', 'What is a 200-day average?'];
  return `<div class="chat${o.dock ? ' in-dock' : ''}" data-chat data-fund="${ctx.fund || ''}" data-page="${esc(ctx.page || 'home')}">
    <div class="chat-top"><div><p class="eyebrow-s">Ask the record</p><p class="chat-ctx" data-ctx>${F ? `Reading: <b>${esc(F.fund.name)}</b>${store.hasRecord(F) ? '' : ' (no process record)'}` : 'Reading: all funds on the platform'}</p></div><span class="badge demo" data-badge>Demo mode</span></div>
    <div class="modes" role="radiogroup" aria-label="Mode">${MODES.map(([v, l], i) => `<label><input type="radio" name="mode-${o.id || 'd'}" value="${v}"${i === 0 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div class="msgs" data-msgs role="log" aria-live="polite" aria-label="Conversation"><div class="msg bot intro"><p>Ask what a fund's rules say, what it did in a month, or what a term means. I only read the published record. I can't advise, forecast or compare.</p></div></div>
    <div class="sugg" data-sugg>${[...sg, ...more].slice(0, 4).map((q) => `<button type="button" class="sg" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="askform" data-form autocomplete="off"><label class="sr" for="q-${o.id || 'd'}">Your question</label><input id="q-${o.id || 'd'}" name="q" type="text" maxlength="500" placeholder="Ask about the record" required><button class="btn primary" type="submit" aria-label="Send">${icon('send')}</button></form>
    <p class="resp small">${RESP(contact)}</p></div>`;
}
function layout({ title, desc, path: p = '/', body, ctx = {}, boot, bodyClass = '' }) {
  const s = require('./assistant').status();
  const nav = (p0) => NAV.map(([h, t]) => `<a href="${h}"${(p === h.split('#')[0] || (h.startsWith('/funds') && p.startsWith('/funds'))) ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  const search = (cls) => `<form class="nsearch ${cls}" action="/funds" role="search"><label class="sr" for="ns-${cls}">Search funds</label>${icon('search')}<input id="ns-${cls}" name="q" type="search" placeholder="Search funds" autocomplete="off" list="fund-names"></form>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Process Receipts</title><meta name="description" content="${esc(desc || 'Illustrative fund platform where every fund can publish a monthly process receipt. Fictional funds and data.')}"><meta name="theme-color" content="#0B1020"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%232DD4A7'/%3E%3Cpath d='M7 4h10v16l-2.5-1.7L12 20l-2.5-1.7L7 20z' fill='none' stroke='%230B1020' stroke-width='1.6'/%3E%3C/svg%3E"><link rel="stylesheet" href="/styles.css"><script src="/boot.js"></script></head>
<body class="${bodyClass}" data-page="${esc(ctx.page || 'home')}" data-fund="${ctx.fund || ''}" data-ai="${s.aiMode ? 1 : 0}" data-on="${s.enabled ? 1 : 0}">
<a class="skip" href="#main">Skip to content</a>
<div class="ribbon" role="note">${RIBBON}</div>
<header class="nav" id="nav"><div class="wrap navin"><a class="brand" href="/" aria-label="Process Receipts, home"><span class="logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0B1020" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/></svg></span><span class="wm">Process Receipts</span></a>
  <nav class="navlinks" aria-label="Main">${nav()}</nav>${search('desk')}
  <button class="menubtn" id="menubtn" type="button" aria-expanded="false" aria-controls="mobmenu" aria-label="Open menu">${icon('menu')}</button></div>
  <div class="mobmenu" id="mobmenu" hidden><nav aria-label="Mobile">${nav()}<a href="/lab">Choice Lab</a>${search('mob')}</nav></div></header>
<datalist id="fund-names">${store.all().map((F) => `<option value="${esc(F.fund.name)}"></option>`).join('')}</datalist>
<main id="main">${body}</main>
<footer class="footer"><div class="wrap"><div class="foot-grid"><div><p class="brand-f">Process Receipts</p><p class="muted2">${RIBBON}</p><p class="muted2 small">Every fund, person and number on this site is made up. Past figures are not a promise of future returns. A fund can follow its rules and still lose money.</p></div>
  <nav aria-label="Footer"><p class="foot-h">Platform</p><a href="/funds">Funds</a><a href="/compare">Compare</a><a href="/lab">Choice Lab</a><a href="/distributor">Distributors</a></nav>
  <nav aria-label="About"><p class="foot-h">About</p><a href="/about#how">How it works</a><a href="/about#score">Process Score</a><a href="/console">Team console (demo)</a><a href="/tests">Assistant tests</a></nav></div></div></footer>
<button class="dock-btn" id="dock-btn" type="button" aria-expanded="false" aria-controls="dock">${icon('chat')}<span>Ask the record</span></button>
<section class="dock" id="dock" role="dialog" aria-label="Ask the record" hidden><button class="dock-x" id="dock-x" type="button" aria-label="Close">${icon('close')}</button>${chatShell(ctx, { dock: true, id: 'dock' })}<details class="dock-g"><summary>What the assistant will and won't do</summary>${guards()}</details></section>
<aside id="drawer" class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title" hidden><div class="dr-in"><button class="dr-x" type="button" id="dr-x" aria-label="Close">${icon('close')}</button><p class="eyebrow-s">Source passage</p><h3 id="dr-title"></h3><p id="dr-text" class="dr-text"></p><p class="small muted" id="dr-id"></p></div></aside><div id="scrim" class="scrim" hidden></div>
${boot ? `<script type="application/json" id="boot">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script>` : ''}
<script src="/shared/rules.js" defer></script><script src="/shared/ledger.js" defer></script><script src="/shared/metrics.js" defer></script><script src="/shared/views.js" defer></script><script src="/app.js" defer></script></body></html>`;
}
module.exports = { layout, chatShell, guards, RIBBON, GUARDS };
