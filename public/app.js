(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var V = window.Views, M = window.Metrics, rm = document.documentElement.classList.contains('rm');
  var bootEl = $('#boot'), BOOT = bootEl ? JSON.parse(bootEl.textContent) : {}, body = document.body;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var j = function (url, opt) { return fetch(url, opt).then(function (r) { return r.json().then(function (d) { d.__ok = r.ok; return d; }); }); };
  var post = function (url, data) { return j(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); };

  /* ---------- nav ---------- */
  var nav = $('#nav');
  function onScroll() { nav.classList.toggle('scrolled', window.scrollY > 8); }
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
  var mb = $('#menubtn'), mm = $('#mobmenu');
  if (mb) mb.addEventListener('click', function () { var o = mb.getAttribute('aria-expanded') === 'true'; mb.setAttribute('aria-expanded', String(!o)); mb.setAttribute('aria-label', o ? 'Open menu' : 'Close menu'); mm.hidden = o; });

  /* ---------- reveal, draw, count ---------- */
  function countUp(el) {
    var to = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0, pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    if (rm || isNaN(to)) return; var t0 = performance.now(), d = 900;
    (function f(t) { var p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = pre + (to * e).toFixed(dec) + suf; if (p < 1) requestAnimationFrame(f); })(t0);
  }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); $$('[data-count]', e.target).forEach(countUp); io.unobserve(e.target); } }); }, { threshold: 0.12 }) : null;
  function observe(root) { $$('.reveal,.draw', root).forEach(function (el) { if (io) io.observe(el); else el.classList.add('in'); }); $$('.strip', root).forEach(function (el) { if (io) io.observe(el); }); }
  observe(document);

  /* ---------- soft navigation (fund tabs, filters) ---------- */
  function soft(url) { return fetch(url, { headers: { 'X-Soft': '1' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-soft]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var target = $('#' + a.dataset.soft); if (!target) return; e.preventDefault();
    var u = new URL(a.href, location.href), tab = u.searchParams.get('tab');
    soft(u.pathname + u.search).then(function (h) {
      target.innerHTML = h; history.pushState({}, '', u.pathname + u.search); afterSwap(target);
      var top = target.getBoundingClientRect().top + window.scrollY - 84; if (!u.hash || u.hash === '#fund-body') window.scrollTo({ top: tab ? top : window.scrollY, behavior: rm ? 'auto' : 'smooth' });
      else { var t = $(u.hash); if (t) t.scrollIntoView({ behavior: rm ? 'auto' : 'smooth' }); }
    }).catch(function () { location.href = a.href; });
  });
  window.addEventListener('popstate', function () { location.reload(); });
  function afterSwap(root) { observe(root); initRanges(root); initLedger(root); initStress(root); initAsof(root); syncCompare(); }

  var flt = $('#flt');
  if (flt) {
    var runFilter = function () {
      var qs = new URLSearchParams(new FormData(flt)).toString();
      soft('/funds?' + qs).then(function (h) { $('#list').innerHTML = h; history.replaceState({}, '', '/funds' + (qs ? '?' + qs : '')); syncCompare(); }).catch(function () { flt.submit(); });
    };
    flt.addEventListener('change', runFilter); flt.addEventListener('input', function (e) { if (e.target.type === 'search') runFilter(); });
    flt.addEventListener('submit', function (e) { e.preventDefault(); runFilter(); });
  }

  /* ---------- compare tray ---------- */
  var KEY = 'pr-compare', get = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var put = function (a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };
  function syncCompare() {
    var ids = get(), tray = $('#cmp-tray');
    $$('[data-compare]').forEach(function (c) { c.checked = ids.some(function (x) { return x.id === c.dataset.compare; }); });
    if (!tray) return; tray.hidden = !ids.length;
    $('#cmp-txt').textContent = ids.length + ' of 3 selected';
    $('#cmp-go').href = '/compare?ids=' + ids.map(function (x) { return x.id; }).join(',');
    $('#cmp-go').style.opacity = ids.length < 2 ? .6 : 1;
  }
  document.addEventListener('change', function (e) {
    var c = e.target.closest('[data-compare]'); if (!c) return;
    var ids = get(), id = c.dataset.compare;
    if (c.checked) { if (ids.length >= 3) { c.checked = false; alert('You can compare up to three funds.'); return; } ids.push({ id: id, name: c.dataset.name }); } else ids = ids.filter(function (x) { return x.id !== id; });
    put(ids); syncCompare();
  });
  var cc = $('#cmp-clear'); if (cc) cc.addEventListener('click', function () { put([]); syncCompare(); });
  syncCompare();
  var cf = $('#cmp-form');
  if (cf) cf.addEventListener('change', function (e) {
    var boxes = $$('[data-cmp-opt]', cf), on = boxes.filter(function (b) { return b.checked; });
    if (on.length > 3) { e.target.checked = false; on = on.filter(function (b) { return b !== e.target; }); }
    boxes.forEach(function (b) { b.closest('label').classList.toggle('on', b.checked); }); cf.elements.ids.value = on.map(function (b) { return b.value; }).join(',');
  });

  /* ---------- fund page widgets ---------- */
  function Dobj() { return { returns: BOOT.returns || [], fund: BOOT.fundInfo || {}, rulebook: BOOT.rulebook, ledger: BOOT.ledger }; }
  function initRanges(root) {
    var box = $('#nav-chart', root); if (!box) return;
    $$('[data-range]', root).forEach(function (b) { b.onclick = function () { if (b.disabled) return; $$('[data-range]', root).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); box.innerHTML = V.navChart(Dobj(), b.dataset.range); $('#nav-leg').innerHTML = V.navLegend(Dobj(), b.dataset.range); }; });
  }
  var LS = null;
  function initLedger(root) {
    var out = $('#ledger-out', root); if (!out) return; var D = Dobj(); LS = V.ledgerState(D, 'worked');
    function paint() { out.innerHTML = V.ledgerResult(D, LS); $('#lump-v').textContent = V.rs(LS.lump); $('#extra-v').textContent = V.rs(LS.extra); $$('#at .tchip').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.at === LS.at)); }); var svg = $('.draw', out); if (svg) svg.classList.add('in'); }
    function rebuild(preset) { LS = V.ledgerState(D, preset); var lump = $('#lump'), ex = $('#extra'); [lump, ex].forEach(function (i) { i.max = LS.max; i.step = LS.step; }); lump.value = LS.lump; ex.value = LS.extra; var tmp = document.createElement('div'); tmp.innerHTML = V.ledgerPanel(D, LS); $('#at').innerHTML = $('#at', tmp).innerHTML; $('#ledger-returns').innerHTML = V.ledgerControls(D, LS); paint(); }
    $$('input[name=preset]', root).forEach(function (r) { r.onchange = function () { rebuild(r.value); }; });
    $('#lump').oninput = function (e) { LS.lump = +e.target.value; paint(); }; $('#extra').oninput = function (e) { LS.extra = +e.target.value; paint(); };
    $('#at').onclick = function (e) { var b = e.target.closest('[data-at]'); if (b) { LS.at = +b.dataset.at; paint(); } };
    $('#ledger-returns').oninput = function (e) { var i = e.target.dataset.i; if (i !== undefined) { var v = parseFloat(e.target.value); if (!isNaN(v)) { LS.returns[+i] = Math.max(-99, v); paint(); } } };
    paint();
  }
  function initStress(root) {
    var sl = $('#stress', root); if (!sl) return; var st = BOOT.fundInfo.stress, D = Dobj();
    sl.oninput = function () {
      var m = +sl.value, r = M.stressRange(m, st), pos = function (v) { return Math.max(0, Math.min(100, v / 40 * 100)); };
      $('#s-m').textContent = m + '%'; $('#s-range').textContent = r.low.toFixed(1) + '% to ' + r.high.toFixed(1) + '%';
      var b = $('#s-band'); b.style.left = pos(r.low) + '%'; b.style.width = (pos(r.high) - pos(r.low)) + '%'; $('#s-mk').style.left = pos(m) + '%';
      $('#s-rules').innerHTML = V.stressRows(D, m); $('#s-sum').innerHTML = V.stressSum(st, m, r);
    };
  }
  function initAsof(root) {
    var s = $('#asof', root); if (!s) return; var D = Dobj();
    s.oninput = function () { var d = V.dayStr(+s.value); $('#asof-val').textContent = d; $('#rules-asof').innerHTML = V.rulesAsOf(D, d); };
  }
  initRanges(document); initLedger(document); initStress(document); initAsof(document);

  /* ---------- print ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-print]'); if (!b) return;
    var src = $('.print-area'); if (!src) return;
    var pr = $('#print-root'); if (!pr) { pr = document.createElement('div'); pr.id = 'print-root'; body.appendChild(pr); }
    pr.innerHTML = '<div class="ribbon">Illustrative prototype. Fictional funds and data. Not investment advice.</div>' + src.outerHTML; body.classList.add('printing'); window.print();
  });
  window.addEventListener('afterprint', function () { body.classList.remove('printing'); var pr = $('#print-root'); if (pr) pr.innerHTML = ''; });

  /* ---------- distributor ---------- */
  var df = $('#dist-form'); if (df) { var fSel = $('#d-fund'); fSel.addEventListener('change', function () { var m = $('#d-month'); if (m) m.disabled = true; df.submit(); }); $('#d-month').addEventListener('change', function () { df.submit(); }); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]'); if (!b) return; var msg = $('#copy-msg'), txt = b.dataset.copy;
    var done = function (ok) { if (msg) msg.textContent = ok ? 'Copied to the clipboard.' : 'Copy did not work. Select the text and copy it by hand.'; };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(false); }); else done(false);
  });

  /* ---------- console ---------- */
  var builder = $('#builder');
  if (builder) {
    var load = function (fund, month) { fetch('/api/console/builder?fund=' + encodeURIComponent(fund) + (month ? '&month=' + month : '')).then(function (r) { return r.text(); }).then(function (h) { builder.innerHTML = h; observe(builder); }); };
    builder.addEventListener('change', function (e) { if (e.target.id === 'cb-fund') load(e.target.value); if (e.target.id === 'cb-month') load($('#cb-fund').value, e.target.value); });
    builder.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return; var cb = $('.cb', builder), p = { fund: cb.dataset.fund, month: cb.dataset.month, action: b.dataset.act, rule: b.dataset.rule || '' };
      if (p.rule) { var ta = $('#rs-' + p.rule); p.text = ta ? ta.value : ''; } else { $$('textarea[data-rule]', builder).forEach(function (t) { /* keep unsaved text */ }); }
      b.disabled = true; var old = b.textContent; if (p.action === 'ai-draft') b.textContent = 'Drafting...';
      post('/api/console/action', p).then(function (d) { builder.innerHTML = d.html; if (d.error) { var m = $('#cb-msg'); m.textContent = d.error; m.hidden = false; m.scrollIntoView({ block: 'nearest' }); } }).catch(function () { b.disabled = false; b.textContent = old; });
    });
  }
  var kb = $('#kill-btn'); if (kb) kb.addEventListener('click', function () { var on = kb.dataset.enabled === '1'; post('/api/console/kill', { enabled: !on }).then(function (s) { kb.dataset.enabled = s.enabled ? '1' : '0'; kb.textContent = s.enabled ? 'Switch off (kill switch)' : 'Switch on'; $('#kill-st').textContent = s.enabled ? 'on' : 'off'; }); });
  $$('[data-ck]').forEach(function (c) { var k = 'pr-ck-' + c.dataset.ck; try { c.checked = localStorage.getItem(k) === '1'; } catch (e) {} c.addEventListener('change', function () { try { localStorage.setItem(k, c.checked ? '1' : '0'); } catch (e) {} }); });

  /* ---------- assistant ---------- */
  var drawer = $('#drawer'), scrim = $('#scrim'), lastFocus = null;
  function openDrawer(id) {
    lastFocus = document.activeElement;
    j('/api/passage/' + encodeURIComponent(id)).then(function (d) { if (d.error) return; $('#dr-title').textContent = d.label || d.doc; $('#dr-text').textContent = d.text; $('#dr-id').textContent = 'Source id ' + d.id; drawer.hidden = false; scrim.hidden = false; requestAnimationFrame(function () { drawer.classList.add('open'); scrim.classList.add('open'); $('#dr-x').focus(); }); });
  }
  function closeDrawer() { drawer.classList.remove('open'); scrim.classList.remove('open'); setTimeout(function () { drawer.hidden = true; scrim.hidden = true; }, rm ? 0 : 250); if (lastFocus) lastFocus.focus(); }
  $('#dr-x').addEventListener('click', closeDrawer); scrim.addEventListener('click', closeDrawer);
  document.addEventListener('click', function (e) { var s = e.target.closest('[data-src]'); if (s) openDrawer(s.dataset.src); });
  var cfgP = j('/api/config');
  function initChat(chat) {
    var msgs = $('[data-msgs]', chat), form = $('[data-form]', chat), input = $('input[name=q]', form), sugg = $('[data-sugg]', chat), busy = false, last = null;
    cfgP.then(function (c) { var b = $('[data-badge]', chat); if (c.aiMode) { b.textContent = 'AI mode'; b.className = 'badge ai'; } if (!c.enabled) { b.textContent = 'Switched off'; } });
    function add(cls, html) { var d = document.createElement('div'); d.className = 'msg ' + cls; d.innerHTML = html; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d; }
    function fmt(a, srcs) {
      var n = {}; srcs.forEach(function (s, i) { n[s.id] = i + 1; });
      return esc(a).replace(/\[([a-z0-9_\/-]+#\d+)\]/g, function (_, id) { return n[id] ? '<button type="button" class="src n" data-src="' + id + '" aria-label="Source ' + n[id] + '">' + n[id] + '</button>' : ''; }).split('\n').map(function (l) { return '<p>' + l + '</p>'; }).join('');
    }
    function ask(q) {
      if (busy || !q.trim()) return; busy = true; add('user', '<span class="who">You</span><p>' + esc(q) + '</p>'); input.value = '';
      var th = add('bot', '<span class="who">Assistant</span><p class="muted">Reading the record...</p>'), mode = ($('input[type=radio]:checked', chat) || {}).value || 'investor';
      post('/api/ask', { question: q, mode: mode, fund: chat.dataset.fund || body.dataset.fund || null, page: chat.dataset.page || body.dataset.page }).then(function (d) {
        busy = false; if (d.error) { th.innerHTML = '<span class="who">Assistant</span><p>' + esc(d.error) + '</p>'; return; }
        last = { question: q, answer: d.answer, sources: (d.sources || []).map(function (s) { return s.id; }) };
        var h = '<span class="who">Assistant</span>';
        if (d.refused) { th.classList.add('refuse'); h += '<p>' + esc(d.answer) + '</p>'; } else h += fmt(d.answer, d.sources || []);
        if (d.sources && d.sources.length) h += '<p class="srcs"><span class="lbl">Sources</span>' + d.sources.map(function (s, i) { return '<button type="button" class="src" data-src="' + s.id + '">' + (i + 1) + ' · ' + esc(s.label || s.doc) + '</button>'; }).join('') + '</p>';
        if (!d.refused && !d.notInRecord && !d.disabled) h += '<p class="msg-act"><button type="button" class="linkbtn" data-report>Report a wrong answer</button></p>';
        th.innerHTML = h; th._last = last;
        if (d.showFalls && chat.dataset.fund) h = th.insertAdjacentHTML('beforeend', '<p class="msg-act"><a class="linkbtn" href="/funds/' + chat.dataset.fund + '?tab=fall#fund-body">Open the fall note</a></p>');
        if (d.suggestions && d.suggestions.length) sugg.innerHTML = d.suggestions.slice(0, 4).map(function (s) { return '<button type="button" class="sg" data-q="' + esc(s) + '">' + esc(s) + '</button>'; }).join('');
        msgs.scrollTop = msgs.scrollHeight;
      }).catch(function () { busy = false; th.innerHTML = '<span class="who">Assistant</span><p>Something went wrong. Please try again.</p>'; });
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });
    chat.addEventListener('click', function (e) {
      var s = e.target.closest('[data-q]'); if (s) ask(s.dataset.q);
      var r = e.target.closest('[data-report]'); if (r) { var m = r.closest('.msg'); if (m && m._last) post('/api/report', m._last).then(function () { r.textContent = 'Reported. Thank you.'; r.disabled = true; }); }
    });
  }
  $$('[data-chat]').forEach(initChat);
  var dock = $('#dock'), dbtn = $('#dock-btn');
  function openDock() { dock.hidden = false; dbtn.setAttribute('aria-expanded', 'true'); body.classList.add('dock-open'); var i = $('input[name=q]', dock); if (i) setTimeout(function () { i.focus(); }, 50); }
  function closeDock() { dock.hidden = true; dbtn.setAttribute('aria-expanded', 'false'); body.classList.remove('dock-open'); dbtn.focus(); }
  dbtn.addEventListener('click', openDock); $('#dock-x').addEventListener('click', closeDock);
  document.addEventListener('click', function (e) { if (e.target.closest('[data-open-dock]')) openDock(); });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (!drawer.hidden) closeDrawer(); else if (!dock.hidden) closeDock(); else if (mb && mb.getAttribute('aria-expanded') === 'true') mb.click(); });

  /* ---------- choice lab ---------- */
  var lab = $('#lab');
  if (lab) {
    var screens = BOOT.screens, funds = BOOT.funds, picks = [], stage = $('#lab-stage'), idx = 0;
    var ret = function (n) { return n === null || n === undefined ? '\u2013' : V.sgn(n); };
    function card(id, rec) {
      var f = funds[id];
      return '<button class="labcard" type="button" data-pick="' + id + '" aria-label="Pick ' + esc(f.name) + '"><span class="lc-n">' + esc(f.name) + '</span><span class="lc-m">' + esc(f.category) + '</span><dl><div><dt>1-year return</dt><dd class="tnum">' + ret(f.ret1y) + '</dd></div><div><dt>Fund size</dt><dd class="tnum">' + V.cr(f.size) + '</dd></div><div><dt>Yearly fee</dt><dd class="tnum">' + f.expense + '%</dd></div><div><dt>Rating</dt><dd>' + (f.stars ? f.stars + ' of 5' : 'No rating yet') + '</dd></div></dl>' +
        (rec ? '<span class="lc-proc"><span class="lc-tag">Publishes a process record</span>' + V.ring(f.score, { size: 48 }) + '<span>' + (f.latestStatus ? V.chip(f.latestStatus) : '') + '<small>Rules in ranges' + (f.receiptCount ? ', monthly receipt' : ', annual note') + '</small></span></span>' : '<span class="lc-proc none"><small>No process record shown</small></span>') + '</button>';
    }
    function show(i) { var s = screens[i]; stage.innerHTML = '<div class="lab-screen"><p class="eyebrow-s">Screen ' + (i + 1) + ' of 3</p><h3>Which fund would you look at first?</h3><div class="labgrid">' + s.options.map(function (id) { return card(id, id === s.record); }).join('') + '</div><button class="btn ghost" type="button" data-pick="none">None of these</button></div>'; }
    lab.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]'); if (!b) return; var s = screens[idx];
      picks.push({ record: s.record, options: s.options, picked: b.dataset.pick }); idx++;
      if (idx < 3) { show(idx); return; }
      var n = picks.filter(function (p) { return p.picked === p.record; }).length, none = picks.filter(function (p) { return p.picked === 'none'; }).length;
      post('/api/lab/result', { picks: picks });
      var lean = n >= 2 ? 'You leaned toward funds that publish a process record.' : n === 1 ? 'You picked a fund with a process record once.' : 'You did not pick a fund with a process record this time.';
      stage.hidden = true; var r = $('#lab-result'); r.hidden = false;
      r.innerHTML = '<p class="eyebrow-s">Your result</p><h3>' + lean + '</h3><div class="stat"><p class="big tnum">' + n + ' of 3</p><p class="muted">screens where you picked the card with a process record' + (none ? ' (' + none + ' with no pick)' : '') + '. By chance alone it would be 1 in 3.</p></div><p class="muted">Nothing about you was saved. Only the picks were counted, anonymously. This is a demo of how a fund house could test its own pages.</p><p><button class="btn primary" type="button" data-reload>Try again</button> <a class="btn ghost" href="/console">See lab results in the console</a></p>';
      r.scrollIntoView({ block: 'nearest' });
    });
    lab.addEventListener('click', function (e) { if (e.target.closest('[data-reload]')) location.reload(); });
  }

  /* ---------- tests ---------- */
  var rt = $('#run-tests');
  if (rt) {
    var tb = $('#tt-body'), sc = $('#tt-score');
    j('/api/tests/questions').then(function (qs) { tb.innerHTML = qs.map(function (q) { return '<tr data-id="' + q.id + '"><td>' + q.id + '</td><td>' + q.type + '</td><td>' + esc(q.question) + '</td><td class="res">Not run</td></tr>'; }).join(''); });
    rt.addEventListener('click', function () {
      rt.disabled = true; sc.textContent = 'Running 30 questions...';
      post('/api/tests/run', {}).then(function (d) {
        rt.disabled = false; if (d.error) { sc.textContent = d.error; return; }
        sc.textContent = d.passed + ' of ' + d.total + ' passed · ' + d.mode;
        d.results.forEach(function (r) { var tr = $('tr[data-id=' + r.id + '] .res', tb); if (tr) { tr.className = 'res ' + (r.pass ? 'pass' : 'fail'); tr.textContent = (r.pass ? 'Pass' : 'Fail') + ' · ' + r.detail; } });
      }).catch(function () { rt.disabled = false; sc.textContent = 'The run failed. Try again.'; });
    });
  }
})();
