(() => {
'use strict';
const { D, cfg } = JSON.parse(document.getElementById('boot-data').textContent);
const V = window.Views, M = window.Metrics, Ledger = window.Ledger, R = window.Rules;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = document.documentElement.classList.contains('rm');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tmp = (html) => { const t = document.createElement('div'); t.innerHTML = html; return t; };

// ---------- nav ----------
const nav = $('#nav');
const onScroll = () => { nav.classList.toggle('scrolled', scrollY > 24); if (!RM) steps(); };
addEventListener('scroll', onScroll, { passive: true });
const mb = $('#menubtn'), mm = $('#mobmenu');
function menu(open) { mm.hidden = !open; mb.setAttribute('aria-expanded', open); mb.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
mb.addEventListener('click', () => menu(mm.hidden));
mm.addEventListener('click', (e) => { if (e.target.closest('a')) menu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mm.hidden) { menu(false); mb.focus(); } });

// ---------- reveal, count-up, draw-in ----------
function countUp(el) {
  const to = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0, pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
  if (RM) { el.textContent = pre + to.toFixed(dec) + suf; return; }
  const t0 = performance.now(), dur = 1300;
  const tick = (t) => { const k = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = pre + (to * e).toFixed(dec) + suf; if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => entries.forEach((en) => {
  if (!en.isIntersecting) return; const el = en.target; io.unobserve(el);
  el.classList.add('in'); $$('[data-count]', el).forEach(countUp); if (el.matches('[data-count]')) countUp(el);
}), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' }) : null;
function watch(root = document) {
  $$('.reveal,.draw,.draw-w,[data-count]', root).forEach((el) => { if (el.classList.contains('in')) return; if (!io || RM) { el.classList.add('in'); return; } io.observe(el); });
}
if (!RM) $$('[data-count]').forEach((el) => { el.textContent = (el.dataset.prefix || '') + (0).toFixed(+el.dataset.dec || 0) + (el.dataset.suffix || ''); });
watch();
const stepsEl = $('.steps');
function steps() { if (!stepsEl) return; const r = stepsEl.getBoundingClientRect(); stepsEl.style.setProperty('--p', clamp((innerHeight * 0.85 - r.top) / r.height, 0.05, 1).toFixed(3)); }
onScroll();

// ---------- fund page: segmented control + hash ----------
const views = D && V.VIEWS.map((v) => v[0]);
function setView(id, hash) {
  if (!views.includes(id)) id = 'receipt';
  views.forEach((v) => { const sel = v === id; const b = $('#seg-' + v); b.setAttribute('aria-selected', sel); b.tabIndex = sel ? 0 : -1; $('#panel-' + v).hidden = !sel; });
  watch($('#panel-' + id));
  if (hash && location.hash !== '#fund-' + id) history.replaceState(null, '', '#fund-' + id);
}
$('.segc').addEventListener('click', (e) => { const b = e.target.closest('.segb'); if (b) setView(b.dataset.view, true); });
$('.segc').addEventListener('keydown', (e) => {
  const i = views.indexOf(document.activeElement.dataset && document.activeElement.dataset.view); if (i < 0) return;
  let n = null; if (e.key === 'ArrowRight') n = (i + 1) % views.length; else if (e.key === 'ArrowLeft') n = (i + views.length - 1) % views.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = views.length - 1;
  if (n !== null) { e.preventDefault(); setView(views[n], true); $('#seg-' + views[n]).focus(); }
});
function applyHash(first) {
  const h = location.hash.slice(1);
  if (h.startsWith('fund-')) { setView(h.slice(5), false); $('#fund').scrollIntoView({ behavior: first || RM ? 'auto' : 'smooth' }); }
}
addEventListener('hashchange', () => applyHash(false));
if (location.hash.startsWith('#fund-')) requestAnimationFrame(() => applyHash(true));

// ---------- receipt ----------
let month = V.latest(D).month;
function setMonth(m) {
  month = m; $('#receipt-doc').innerHTML = V.receiptDoc(D, m); watch($('#receipt-doc'));
  $$('.scrub .dot').forEach((d) => d.setAttribute('aria-pressed', d.dataset.month === m));
}
$('.scrub').addEventListener('click', (e) => { const d = e.target.closest('.dot'); if (d) setMonth(d.dataset.month); });
$('.scrub').addEventListener('keydown', (e) => {
  const dots = $$('.scrub .dot'), i = dots.indexOf(document.activeElement); if (i < 0) return;
  let n = null; if (e.key === 'ArrowRight') n = Math.min(i + 1, dots.length - 1); else if (e.key === 'ArrowLeft') n = Math.max(i - 1, 0);
  if (n !== null) { e.preventDefault(); dots[n].focus(); setMonth(dots[n].dataset.month); }
});

// ---------- rulebook ----------
const asof = $('#asof');
asof.addEventListener('input', () => { const d = V.dayStr(+asof.value); $('#asof-val').textContent = d; $('#rules-asof').innerHTML = V.rulesAsOf(D, d); });

// ---------- ledger ----------
let S = V.ledgerState(D, 'worked');
function ledgerRefresh(full) {
  const t = tmp(V.ledgerPanel(D, S));
  $('#ledger-out').innerHTML = $('#ledger-out', t).innerHTML; watch($('#ledger-out'));
  if (full) { $('#ledger-ctl').innerHTML = $('#ledger-ctl', t).innerHTML; }
  else { $('#lump-v').textContent = V.rs(S.lump); $('#extra-v').textContent = V.rs(S.extra); }
  $$('#at .tchip').forEach((c) => c.setAttribute('aria-pressed', +c.dataset.at === S.at));
  $$('#ledger-out .draw').forEach((s) => s.classList.add('in'));
}
$$('input[name=preset]').forEach((r) => r.addEventListener('change', () => { S = V.ledgerState(D, r.value); ledgerRefresh(true); }));
$('#panel-ledger').addEventListener('input', (e) => {
  if (e.target.id === 'lump') { S.lump = +e.target.value; ledgerRefresh(false); }
  else if (e.target.id === 'extra') { S.extra = +e.target.value; ledgerRefresh(false); }
  else if (e.target.dataset.i !== undefined) { const v = parseFloat(e.target.value); S.returns[+e.target.dataset.i] = isNaN(v) ? 0 : clamp(v, -99, 1000); ledgerRefresh(false); }
});
$('#panel-ledger').addEventListener('click', (e) => { const c = e.target.closest('.tchip'); if (c) { S.at = +c.dataset.at; ledgerRefresh(false); } });

// ---------- stress ----------
$('#panel-fall').addEventListener('input', (e) => {
  if (e.target.id !== 'stress') return;
  const m = +e.target.value, t = tmp(V.stressInit(D, m));
  ['s-m', 's-range', 's-sum', 's-flag'].forEach((id) => { $('#' + id).textContent = $('#' + id, t).textContent; });
  $('#s-band').style.left = $('#s-band', t).style.left; $('#s-band').style.width = $('#s-band', t).style.width; $('#s-mk').style.left = $('#s-mk', t).style.left;
  $('#s-rules li[data-rule=R2]').classList.toggle('hot', $('#s-rules li[data-rule=R2]', t).classList.contains('hot'));
});

// ---------- print (clone into a print root so nothing else takes pages) ----------
function printNode(html) {
  let root = $('#print-root'); if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
  root.innerHTML = `<div class="ribbon">Illustrative prototype. Fictional fund and data. Not investment advice. You cannot invest here.</div>` + html;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; removeEventListener('afterprint', done); };
  addEventListener('afterprint', done); window.print();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-print]'); if (!b) return;
  printNode(b.dataset.print === 'receipt' ? $('#receipt-doc').innerHTML : $('#sheet').innerHTML);
});

// ---------- distributors ----------
const sm = $('#smonth'); sm.value = V.latest(D).month;
sm.addEventListener('change', () => { $('#sheet').innerHTML = V.sheetHtml(D, sm.value); $('#jsonprev').textContent = V.jsonPreview(D, sm.value); });
$('#copy').addEventListener('click', async () => {
  const text = V.sheetText(D, sm.value), s = $('#copied');
  try { await navigator.clipboard.writeText(text); s.textContent = 'Copied. Paste it into your client message.'; }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); s.textContent = 'Copied. Paste it into your client message.'; } catch { s.textContent = 'Could not copy. Use the sheet above.'; } ta.remove(); }
});

// ---------- source drawer ----------
const drawer = $('#drawer'), scrim = $('#scrim'); let opener = null;
async function openPassage(id, from) {
  try {
    const p = await (await fetch('/api/passage/' + encodeURIComponent(id))).json();
    $('#dr-title').textContent = p.label; $('#dr-text').textContent = p.text; $('#dr-id').textContent = 'Source id: ' + p.id;
  } catch { return; }
  opener = from || document.activeElement; drawer.hidden = false; scrim.hidden = false;
  requestAnimationFrame(() => { drawer.classList.add('open'); scrim.classList.add('open'); $('#dr-x').focus(); });
}
function closeDrawer() { drawer.classList.remove('open'); scrim.classList.remove('open'); setTimeout(() => { drawer.hidden = true; scrim.hidden = true; }, RM ? 0 : 350); if (opener && opener.focus) opener.focus(); }
$('#dr-x').addEventListener('click', closeDrawer); scrim.addEventListener('click', closeDrawer);
drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); if (e.key === 'Tab') { const f = $$('button,a[href]', drawer); if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } } });

// ---------- chat ----------
let mode = 'investor', n = 0; const answers = {}, chat = $('#chat');
const esc = V.esc;
function add(cls, html) { const d = document.createElement('div'); d.className = 'msg ' + cls; d.innerHTML = html; chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d; }
$$('input[name=who]').forEach((r) => r.addEventListener('change', () => {
  mode = r.value;
  if (mode === 'distributor') add('bot', '<span class="who">Assistant</span><p>Distributor mode. Same record, facts only. The one-page sheet and data feed are <a href="#distributors">further down</a>.</p>');
}));
function typeText(el, text, done) {
  if (RM) { el.textContent = text; done(); return; }
  const words = text.split(/(\s+)/); let i = 0; el.classList.add('caret'); el.textContent = '';
  const step = () => { const batch = words.slice(i, i + 3).join(''); el.textContent += batch; i += 3; chat.scrollTop = chat.scrollHeight; if (i < words.length) setTimeout(step, 28); else { el.classList.remove('caret'); done(); } };
  step();
}
async function ask(q) {
  $('#q').value = ''; add('user', `<span class="who">You</span>${esc(q)}`);
  const wait = add('bot', '<span class="who">Assistant</span><span class="muted">Checking the record…</span>');
  let j;
  try { const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, mode }) }); j = await r.json(); if (!r.ok) throw new Error(j.error || 'Request failed'); }
  catch (e) { wait.innerHTML = `<span class="who">Assistant</span><span class="errtxt">Something went wrong: ${esc(e.message)}. Please try again.</span>`; return; }
  const idx = {}; (j.sources || []).forEach((s, i) => { idx[s.id] = i + 1; });
  const key = 'a' + (++n); answers[key] = { question: q, answer: j.answer, sources: (j.sources || []).map((s) => s.id) };
  const plain = j.answer.replace(/\[[a-z0-9-]+#\d+\]/g, '');
  const head = j.refused ? `<h4>${['advice', 'tax', 'personal'].includes(j.category) ? "I can't advise on that." : "I can't help with that one."} Here is what I can show you:</h4>` : '';
  if (j.refused) wait.classList.add('refuse');
  wait.innerHTML = `<span class="who">Assistant</span>${head}<div class="ans"></div>`;
  typeText($('.ans', wait), plain, () => {
    let last = null;
    const final = esc(j.answer).replace(/\[([a-z0-9-]+#\d+)\]/g, (_, id) => (!idx[id] || id === last) ? '' : (last = id, `<button class="src n" type="button" data-src="${id}" aria-label="Open source ${idx[id]}">${idx[id]}</button>`)).replace(/\s+(<button)/g, '$1');
    let h = final;
    if (j.sources && j.sources.length) h += `<div class="srcs"><span class="lbl">Sources</span>${j.sources.map((s, i) => `<button class="src" type="button" data-src="${s.id}">${i + 1}. ${esc(s.label)}</button>`).join('')}</div>`;
    if (j.related && j.related.length) h += `<div class="srcs"><span class="lbl">Also see</span>${j.related.map((s) => `<button class="src" type="button" data-src="${s.id}">${esc(s.label)}</button>`).join('')}</div>`;
    if (j.suggestions && j.suggestions.length) h += `<div class="srcs"><span class="lbl">${j.refused ? 'Try' : 'Questions I can answer'}</span>${j.suggestions.map((s) => `<button class="sq" type="button" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
    if (j.showFalls) h += `<p class="notice" style="margin:12px 0 0">Past fall: largest fall so far ${D.fund.largestFall.depthPct}% over four weeks to the end of March 2026. Past figures, not a promise. <a href="#fund-fall">Open the fall note</a>.</p>`;
    if (!j.disabled && !j.refused) h += `<p style="margin-top:8px"><button class="linkbtn" type="button" data-report="${key}">Report a wrong answer</button></p>`;
    $('.ans', wait).innerHTML = h; chat.scrollTop = chat.scrollHeight;
  });
}
$('#askform').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#q').value.trim(); if (v) ask(v); });
document.addEventListener('click', async (e) => {
  const s = e.target.closest('[data-src]'); if (s) return openPassage(s.dataset.src, s);
  const q = e.target.closest('[data-q]'); if (q && !q.disabled) { $('#ask').scrollIntoView({ behavior: 'auto', block: 'start' }); return ask(q.dataset.q); }
  const r = e.target.closest('[data-report]'); if (r) { r.disabled = true; try { await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(answers[r.dataset.report]) }); r.textContent = 'Thank you. Logged for review.'; } catch { r.textContent = 'Could not send'; r.disabled = false; } }
});
})();
