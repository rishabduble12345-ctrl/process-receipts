const express = require('express');
const fs = require('fs'), path = require('path');
const assistant = require('./assistant');
const corpus = require('./corpus');
const suite = require('./testSuite');
const page = require('./page');
const nodeModules = path.join(__dirname, '..', 'node_modules');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const J = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  });
  next();
});

app.use('/fonts/inter', express.static(path.join(nodeModules, '@fontsource-variable/inter-tight/files'), { maxAge: '30d', immutable: true }));
app.use('/fonts/serif', express.static(path.join(nodeModules, '@fontsource/instrument-serif/files'), { maxAge: '30d', immutable: true }));
app.get('/', (req, res) => res.type('html').send(page.render(assistant.status())));
app.get('/healthz', (req, res) => res.type('text').send('ok'));

// Small in-memory rate limit. Nothing about the visitor is stored.
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const now = Date.now(), k = req.ip + req.path, arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    arr.push(now); hits.set(k, arr); next();
  };
}
setInterval(() => hits.clear(), 3600 * 1000).unref();

app.get('/api/config', (req, res) => res.json({ ...assistant.status(), contact: J('fund.json').people.assistantContact, model: undefined }));
app.get('/api/data', (req, res) => {
  const fund = J('fund.json'), rulebook = J('rulebook.json'), receipts = J('receipts.json').receipts, returns = J('returns.json').months, ledger = J('ledger.json');
  res.json({ fund, rulebook, receipts, returns, survey: J('survey.json'), ledger: { ...ledger, investors: undefined, investorCount: ledger.investors.length }, docs: corpus.publicDocs() });
});
app.get('/api/passage/:id', (req, res) => {
  const c = corpus.get(req.params.id);
  if (!c) return res.status(404).json({ error: 'No such passage' });
  res.json({ id: c.id, label: c.label, doc: c.doc, section: c.section, text: c.text });
});
app.get('/api/doc/:id', (req, res) => {
  const chunks = corpus.chunks().filter((c) => c.doc === req.params.id);
  if (!chunks.length) return res.status(404).json({ error: 'No such document' });
  res.json({ id: req.params.id, title: chunks[0].docTitle, sections: chunks.map((c) => ({ id: c.id, section: c.section, text: c.text })) });
});

app.post('/api/chat', limit(30, 10 * 60 * 1000), async (req, res) => {
  try {
    const { question, mode } = req.body || {};
    res.json(await assistant.ask(question, mode));
  } catch (e) { console.error(e); res.status(500).json({ error: 'Something went wrong. Please try again.' }); }
});
app.post('/api/report', limit(10, 10 * 60 * 1000), (req, res) => {
  const b = req.body || {};
  assistant.appendLog('reports.jsonl', {
    time: new Date().toISOString(), question: assistant.redact(String(b.question || '').slice(0, 500)),
    answer: String(b.answer || '').slice(0, 2000), sources: (Array.isArray(b.sources) ? b.sources : []).slice(0, 10).map((s) => String(s).slice(0, 80)),
  });
  res.json({ ok: true });
});

// Feeds for distributors (facts only).
function feedRows(month) {
  const receipts = J('receipts.json').receipts.filter((r) => !month || r.month === month);
  const rows = [];
  for (const r of receipts) for (const x of r.rules) rows.push({ month: r.month, rule: x.id, rule_name: x.title, rule_said: x.said, fund_did: x.did, gap: x.gapText, status: ({ on: 'On rule', near: 'Near edge', explained: 'Off rule, explained', off: 'Off rule' })[x.status], reason: x.reason || '', fund_return_pct: r.fundReturnPct, benchmark_return_pct: r.benchmarkReturnPct });
  return rows;
}
app.get('/api/feed.json', (req, res) => {
  res.set('Content-Disposition', 'attachment; filename="process-receipts-feed.json"');
  res.json({ notice: 'Illustrative prototype. Fictional fund and data. Facts only. Not investment advice.', fund: J('fund.json').name, rows: feedRows(req.query.month) });
});
app.get('/api/feed.csv', (req, res) => {
  const rows = feedRows(req.query.month);
  const cols = Object.keys(rows[0] || { month: 1 });
  const esc = (v) => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="process-receipts-feed.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n');
});

let lastSuite = { at: 0, result: null, running: null };
app.get('/api/tests/questions', (req, res) => res.json(suite.QUESTIONS.map(({ id, type, question }) => ({ id, type, question }))));
app.post('/api/tests/run', async (req, res) => {
  if (lastSuite.result && Date.now() - lastSuite.at < 60000) return res.json({ ...lastSuite.result, cached: true });
  try {
    lastSuite.running = lastSuite.running || suite.run().finally(() => { lastSuite.running = null; });
    lastSuite.result = await lastSuite.running; lastSuite.at = Date.now();
    res.json(lastSuite.result);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Test run failed.' }); }
});

app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.get('/tests', (req, res) => res.sendFile(path.join(ROOT, 'public', 'tests.html')));
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
app.use((req, res) => res.status(404).type('text').send('Not found'));

module.exports = app;
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => {
    const s = assistant.status();
    console.log(`Process Receipts listening on :${port}. Assistant: ${s.enabled ? (s.aiMode ? 'AI mode (' + s.model + ')' : 'Demo mode') : 'switched off'}`);
  });
}
