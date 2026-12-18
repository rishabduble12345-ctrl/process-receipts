const express = require('express');
const path = require('path');
const assistant = require('./assistant'), corpus = require('./corpus'), suite = require('./testSuite'), store = require('./store'), pages = require('./pages'), feed = require('./feed'), cons = require('./console');
const M = require('../shared/metrics');
const ROOT = path.join(__dirname, '..'), nodeModules = path.join(ROOT, 'node_modules');
const app = express();
app.disable('x-powered-by');
app.use(require('compression')());
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({ 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  next();
});
app.use('/fonts/inter', express.static(path.join(nodeModules, '@fontsource-variable/inter-tight/files'), { maxAge: '30d', immutable: true }));
app.use('/fonts/serif', express.static(path.join(nodeModules, '@fontsource/instrument-serif/files'), { maxAge: '30d', immutable: true }));
app.get('/healthz', (req, res) => res.type('text').send('ok'));

const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => { const now = Date.now(), k = req.ip + req.path, arr = (hits.get(k) || []).filter((t) => now - t < windowMs); if (arr.length >= max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' }); arr.push(now); hits.set(k, arr); next(); };
}
setInterval(() => hits.clear(), 3600 * 1000).unref();
const html = (res, s) => res.type('html').send(s);
const soft = (req) => req.get('x-soft') === '1';

// ---- pages ----
app.get('/', (req, res) => html(res, pages.home()));
app.get('/funds', (req, res) => { const p = pages.funds(req.query); html(res, soft(req) ? p.list : p.html); });
app.get('/funds/:id', (req, res) => { const p = pages.fund(req.params.id, req.query); if (!p) return res.status(404).type('html').send(pages.notFound()); html(res, soft(req) ? p.body : p.html); });
app.get('/compare', (req, res) => html(res, pages.compare(req.query)));
app.get('/distributor', (req, res) => { const p = pages.distributor(req.query); html(res, soft(req) ? p.inner : p.html); });
app.get('/console', (req, res) => html(res, pages.consolePage()));
app.get('/lab', (req, res) => html(res, pages.lab()));
app.get('/about', (req, res) => html(res, pages.about()));
app.get('/tests', (req, res) => html(res, pages.tests()));

// ---- data API ----
app.get('/api/config', (req, res) => res.json({ ...assistant.status(), contact: 'Meera Iyer, Investor Information Officer', model: undefined }));
app.get('/api/funds', (req, res) => { const { rows } = pages.filterSort(req.query); res.json({ notice: feed.NOTICE, funds: rows }); });
app.get('/api/funds/:id', (req, res) => {
  const F = store.get(req.params.id); if (!F) return res.status(404).json({ error: 'No such fund' });
  res.json({ ...store.listRow(F), fund: F.fund, processScore: M.processScore(F, store.AS_OF), rulebook: F.rulebook, months: F.receipts.map((r) => ({ month: r.month, status: M.monthStatus(r) })), holdings: F.holdings });
});
app.get('/api/funds/:id/receipt/:month', (req, res) => { const F = store.get(req.params.id), r = F && feed.receiptOf(F, req.params.month); if (!r) return res.status(404).json({ error: 'No such receipt' }); res.json(r); });
app.get('/api/funds/:id/ledger', (req, res) => { const F = store.get(req.params.id); if (!F) return res.status(404).json({ error: 'No such fund' }); if (!F.ledger) return res.status(404).json({ error: 'This fund publishes no investor-return ledger yet.' }); res.json({ ...F.ledger, investors: undefined, investorCount: F.ledger.investors.length }); });
app.get('/api/feed/:id/:file', (req, res) => {
  const m = req.params.file.match(/^(\d{4}-\d{2})\.(csv|json)$/), F = store.get(req.params.id); if (!m || !F) return res.status(404).json({ error: 'Not found' });
  const [, month, ext] = m;
  if (ext === 'json') { const j = feed.json(F, month); if (!j) return res.status(404).json({ error: 'No such receipt' }); res.set('Content-Disposition', `attachment; filename="${F.id}-${month}.json"`); return res.json(j); }
  const c = feed.csv(F, month); if (!c) return res.status(404).type('text').send('No such receipt');
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${F.id}-${month}.csv"` }); res.send(c);
});
app.get('/api/tests/questions', (req, res) => res.json(suite.QUESTIONS.map((t) => ({ id: t.id, type: t.type, question: t.question }))));
app.get('/api/passage/:id(*)', (req, res) => { const c = corpus.get(req.params.id); if (!c) return res.status(404).json({ error: 'No such passage' }); res.json({ id: c.id, label: c.label, doc: c.doc, section: c.section, text: c.text }); });

// ---- assistant ----
app.post('/api/ask', limit(40, 10 * 60 * 1000), async (req, res) => {
  try { const { question, mode, fund, page } = req.body || {}; res.json(await assistant.ask(question, mode, { fund, page })); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Something went wrong. Please try again.' }); }
});
app.post('/api/report', limit(10, 10 * 60 * 1000), (req, res) => {
  const b = req.body || {};
  assistant.appendLog('reports.jsonl', { time: new Date().toISOString(), question: assistant.redact(String(b.question || '').slice(0, 500)), answer: String(b.answer || '').slice(0, 2000), sources: (Array.isArray(b.sources) ? b.sources : []).slice(0, 10).map((s) => String(s).slice(0, 80)) });
  res.json({ ok: true });
});
let lastSuite = { at: 0, result: null, running: null };
app.post('/api/tests/run', async (req, res) => {
  if (lastSuite.result && Date.now() - lastSuite.at < 60000) return res.json({ ...lastSuite.result, cached: true });
  try { lastSuite.running = lastSuite.running || suite.run().finally(() => { lastSuite.running = null; }); lastSuite.result = await lastSuite.running; lastSuite.at = Date.now(); res.json(lastSuite.result); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Test run failed.' }); }
});

// ---- console and lab ----
app.get('/api/console/builder', (req, res) => html(res, cons.builderHtml(req.query.fund, req.query.month)));
app.post('/api/console/action', limit(120, 10 * 60 * 1000), async (req, res) => {
  const b = req.body || {}; const r = await cons.act({ fund: String(b.fund), month: String(b.month), action: String(b.action), rule: String(b.rule || ''), text: b.text });
  const out = { html: cons.builderHtml(b.fund, b.month) }; if (r.error) out.error = r.error; res.json(out);
});
app.post('/api/console/kill', limit(30, 10 * 60 * 1000), (req, res) => { assistant.setEnabled(!!(req.body && req.body.enabled)); res.json(assistant.status()); });
app.post('/api/lab/result', limit(20, 10 * 60 * 1000), (req, res) => {
  const picks = Array.isArray(req.body && req.body.picks) ? req.body.picks.slice(0, 3) : [], clean = [];
  for (const p of picks) {
    const opts = Array.isArray(p.options) ? p.options.filter((id) => store.get(id)).slice(0, 3) : [];
    if (opts.length !== 3 || !store.get(p.record) || !(p.picked === 'none' || opts.includes(p.picked))) return res.status(400).json({ error: 'Bad pick' });
    clean.push({ record: p.record, picked: p.picked, pickedRecord: p.picked === p.record });
  }
  if (clean.length !== 3) return res.status(400).json({ error: 'Three picks needed' });
  store.state.lab.push({ t: new Date().toISOString().slice(0, 10), picks: clean }); store.state.lab = store.state.lab.slice(-500); store.saveState();
  res.json({ ok: true });
});

app.use('/shared', express.static(path.join(ROOT, 'shared'), { index: false, maxAge: '1h' }));
app.use(express.static(path.join(ROOT, 'public'), { extensions: [], maxAge: '1h' }));
app.use((req, res) => res.status(404).type('html').send(pages.notFound()));
module.exports = app;
if (require.main === module) {
  const port = process.env.PORT || 3000;
  // Free hosting spins a service down after ~15 idle minutes. While it is awake, a request to its own public
  // address every 10 minutes counts as traffic and keeps it awake. Only runs on Render (RENDER_EXTERNAL_URL).
  if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_AWAKE !== 'false') setInterval(() => { fetch(process.env.RENDER_EXTERNAL_URL + '/healthz').catch(() => {}); }, 10 * 60 * 1000).unref();
  app.listen(port, '0.0.0.0', () => { const s = assistant.status(); console.log(`Process Receipts listening on :${port}. Assistant: ${s.enabled ? (s.aiMode ? 'AI mode (' + s.model + ')' : 'Demo mode') : 'switched off'}`); });
}
