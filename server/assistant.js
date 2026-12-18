// The assistant pipeline: guardrails -> retrieval -> (AI model or demo extract) -> post-check -> log.
const fs = require('fs'), path = require('path');
const corpus = require('./corpus');
const guard = require('./guard');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, 'systemPrompt.md'), 'utf8');
const FOLLOW = /follow|stick|stay|within|on rule|off rule|break|broke|gap|comply|obey|near edge|rules?\b.*\b(in|for)\b/i;
const DEMO_COVERAGE = 0.6, AI_COVERAGE = 0.3;

const cfg = () => ({
  enabled: String(process.env.ASSISTANT_ENABLED || 'true').toLowerCase() !== 'false',
  key: (process.env.ANTHROPIC_API_KEY || '').trim(),
  model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
});

// Redact anything that looks like an email or a long number before writing a log line. No IPs are logged.
const redact = (s) => String(s).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\d[\d\s-]{6,}\d/g, '[number]');
function appendLog(file, obj) {
  try { fs.mkdirSync(LOG_DIR, { recursive: true }); fs.appendFileSync(path.join(LOG_DIR, file), JSON.stringify(obj) + '\n'); } catch (e) { console.error('log failed', e.message); }
}
const pub = (c) => ({ id: c.id, label: c.label, doc: c.doc, section: c.section, text: c.text });
const withSources = (ids) => ids.map((id) => corpus.get(id)).filter(Boolean).map(pub);

const base = (extra) => ({ refused: false, notInRecord: false, sources: [], related: [], suggestions: [], ...extra });
const notInRecord = (q, mode, check) => base({ mode, answer: guard.NOT_IN_RECORD, notInRecord: true, suggestions: guard.suggest(q), check });

// ---- Demo mode: extract the closest passage. No AI. ----
function demoAnswer(q, hits, month) {
  const wantsFollow = FOLLOW.test(q);
  let top = hits[0].chunk;
  if (month && wantsFollow) { const s = corpus.get(`receipt-${month}#1`); if (s) top = s; }
  const sentences = top.text.split(/(?<=[.!?])\s+/);
  let out = [], len = 0;
  for (const s of sentences) { if (len + s.length > 700 && out.length) break; out.push(s); len += s.length; }
  const answer = 'Closest passage in the record: ' + out.map((s) => s.replace(/([.!?])$/, `[${top.id}]$1`)).join(' ');
  return { answer, ids: [top.id], related: hits.map((h) => h.chunk.id).filter((id) => id !== top.id).slice(0, 2) };
}

// ---- AI mode ----
function buildPassages(q, hits, month) {
  const chosen = new Map();
  if (month) for (const c of corpus.chunks().filter((c) => c.month === month)) chosen.set(c.id, c);
  for (const h of hits) { if (chosen.size >= 9) break; chosen.set(h.chunk.id, h.chunk); }
  return [...chosen.values()];
}
async function callModel(q, mode, passages, c) {
  const body = {
    model: c.model, max_tokens: 500, temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: `<mode>${mode}</mode>\n<passages>\n${passages.map((p) => `[${p.id}] (${p.label})\n${p.text}`).join('\n\n')}\n</passages>\n<question>\n${q}\n</question>` }],
  };
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-api-key': c.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('model http ' + r.status);
    const j = await r.json();
    return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  } finally { clearTimeout(timer); }
}

async function ask(question, mode = 'investor', opts = {}) {
  const c = { ...cfg(), ...(opts.config || {}) };
  mode = mode === 'distributor' ? 'distributor' : 'investor';
  const q = String(question || '').trim().slice(0, 500);
  const t0 = Date.now();
  const model = opts.callModel || callModel;
  let res, passages = [];
  if (!c.enabled) {
    res = base({ mode, disabled: true, answer: 'The assistant is switched off. The documents below are still available.' });
  } else if (!q) {
    res = base({ mode, answer: 'Type a question about the fund\'s rules or receipts.', suggestions: guard.suggest('') });
  } else {
    const cat = guard.classify(q);
    if (cat) {
      res = base({ mode, refused: true, category: cat, answer: guard.refusalText(cat), suggestions: guard.suggest(q) });
    } else {
      const { hits, terms, month } = corpus.search(q, { k: 5 });
      const useAI = !!c.key && !opts.forceDemo;
      const best = hits[0];
      const cov = best ? corpus.coverage(terms, hits.slice(0, 3).map((h) => h.chunk)) : 0;
      const followMonth = !!month && FOLLOW.test(q) && !!corpus.get(`receipt-${month}#1`);
      if (!best || (!followMonth && cov < (useAI ? AI_COVERAGE : DEMO_COVERAGE))) {
        res = notInRecord(q, mode, { ok: true, reason: 'low-coverage', coverage: +cov.toFixed(2) });
      } else if (!useAI) {
        const d = demoAnswer(q, hits, month); passages = [corpus.get(d.ids[0])];
        const chk = guard.postCheck(d.answer, passages);
        res = chk.ok ? base({ mode, answer: d.answer, sources: withSources(d.ids), related: withSources(d.related), check: chk, engine: 'demo' }) : notInRecord(q, mode, chk);
      } else {
        passages = buildPassages(q, hits, month);
        let text;
        try { text = await model(q, mode, passages, c); } catch (e) {
          const d = demoAnswer(q, hits, month); passages = [corpus.get(d.ids[0])];
          res = base({ mode, answer: d.answer, sources: withSources(d.ids), related: withSources(d.related), check: { ok: true, fallback: 'model-error: ' + e.message }, engine: 'demo-fallback' });
        }
        if (!res) {
          const ref = text.match(/^REFUSE:\s*(\w+)/i);
          if (/^NOT_IN_RECORD\b/i.test(text)) res = notInRecord(q, mode, { ok: true, reason: 'model-said-not-in-record' });
          else if (ref) { const cat2 = guard.REFUSALS[ref[1].toLowerCase()] ? ref[1].toLowerCase() : 'advice'; res = base({ mode, refused: true, category: cat2, answer: guard.refusalText(cat2), suggestions: guard.suggest(q), engine: 'ai' }); }
          else {
            const chk = guard.postCheck(text, passages);
            if (chk.ok) {
              const norm = guard.normalise(text).trim();
              res = base({ mode, answer: norm, sources: withSources(guard.citedIds(norm)), check: chk, engine: 'ai' });
            } else res = notInRecord(q, mode, chk);
          }
        }
      }
    }
  }
  // Fixed replies are our own text, but they still go through the banned-word check.
  if (guard.hasBanned(res.answer)) res = notInRecord(q, mode, { ok: false, reason: 'banned-word-final' });
  if (/fall|drop|drawdown|decline|crash/i.test(q) && !res.refused && !res.notInRecord && !res.disabled) res.showFalls = true;
  res.mode = mode;
  if (!opts.noLog && q) appendLog('assistant.jsonl', { time: new Date().toISOString(), mode, engine: res.engine || (res.refused ? 'rules' : 'none'), question: redact(q), passages: passages.map((p) => p.id), answer: res.answer, refusal: !!res.refused, notInRecord: !!res.notInRecord, postCheck: res.check || null, ms: Date.now() - t0 });
  return res;
}
const status = () => { const c = cfg(); return { enabled: c.enabled, aiMode: !!c.key, model: c.model }; };
module.exports = { ask, status, appendLog, redact };
