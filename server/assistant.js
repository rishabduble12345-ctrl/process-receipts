// The assistant pipeline: guardrails -> scope -> retrieval -> (AI with tools, or demo extract) -> post-check -> log.
const fs = require('fs'), path = require('path');
const corpus = require('./corpus'), guard = require('./guard'), store = require('./store'), tools = require('./tools');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, 'systemPrompt.md'), 'utf8');
const FOLLOW = /follow|stick|stay|within|on rule|off rule|break|broke|gap|comply|obey|near edge|rules?\b.*\b(in|for)\b/i;
const PROCESSY = /\b(rules?|rulebook|receipts?|follow\w*|process|gap|change log|ledger|investor return|independent|review trigger|score)\b/i;
const LISTQ = /\bwhich funds?\b|\blist (of )?(the )?funds\b|\bhow many funds\b|\bfunds? (that|which) (publish|have)\b|\bwhat funds\b/i;
const DEMO_COVERAGE = 0.6, AI_COVERAGE = 0.3;

const runtime = { enabled: null };
const setEnabled = (b) => { runtime.enabled = b; };
const cfg = () => ({ enabled: runtime.enabled !== null ? runtime.enabled : String(process.env.ASSISTANT_ENABLED || 'true').toLowerCase() !== 'false', key: (process.env.ANTHROPIC_API_KEY || '').trim(), model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5' });
const redact = (s) => String(s).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\d[\d\s-]{6,}\d/g, '[number]');
function appendLog(file, obj) { try { fs.mkdirSync(LOG_DIR, { recursive: true }); fs.appendFileSync(path.join(LOG_DIR, file), JSON.stringify(obj) + '\n'); } catch (e) { console.error('log failed', e.message); } }
const pub = (c) => ({ id: c.id, label: c.label, doc: c.doc, fund: c.fund, section: c.section, text: c.text });
const withSources = (ids) => ids.map((id) => corpus.get(id)).filter(Boolean).map(pub);
const base = (extra) => ({ refused: false, notInRecord: false, sources: [], related: [], suggestions: [], ...extra });

function demoAnswer(q, hits, month, funds) {
  let top = hits[0].chunk;
  if (month && FOLLOW.test(q) && funds && funds.length === 1) { const s = corpus.get(`${funds[0]}/receipt-${month}#1`); if (s) top = s; }
  const sentences = top.text.split(/(?<=[.!?])\s+/); let out = [], len = 0;
  for (const s of sentences) { if (len + s.length > 700 && out.length) break; out.push(s); len += s.length; }
  return { answer: 'Closest passage in the record: ' + out.map((s) => s.replace(/([.!?])$/, `[${top.id}]$1`)).join(' '), ids: [top.id], related: hits.map((h) => h.chunk.id).filter((id) => id !== top.id).slice(0, 2) };
}
// "Which funds publish a receipt?" Built from the list passages so every number is in a cited passage.
function listAnswer() {
  const rows = store.list().filter((r) => r.hasRecord), ids = [];
  const lines = rows.map((r, i) => { const c = corpus.siteChunks('funds').find((x) => x.section === r.name); ids.push(c.id); return `${i ? '- ' : 'Funds that publish a process record: '}${r.name} (illustrative) has a Process Score of ${r.score} and ${r.receiptCount} monthly receipts [${c.id}].`; });
  return { answer: lines.join('\n'), ids };
}
const NO_REC = 'This fund publishes no rulebook or monthly receipt, so its process cannot be checked here.';

async function callApi(body, c) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-api-key': c.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: c.model, max_tokens: 600, temperature: 0, system: SYSTEM_PROMPT, tools: tools.DEFS, ...body }) });
    if (!r.ok) throw new Error('model http ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
// AI mode: the model may call tools; every passage it sees is remembered so the post-check can verify sources and numbers.
async function aiAnswer(q, mode, ctx, passages, c, call) {
  const seen = new Map(passages.map((p) => [p.id, p]));
  const head = `<context>mode=${mode}; page=${ctx.page || 'home'}; current_fund=${ctx.fund || 'none'}; fund_ids=${store.ORDER.join(',')}</context>\n<passages>\n${passages.map((p) => `[${p.id}] (${p.label})\n${p.text}`).join('\n\n')}\n</passages>\n<question>\n${q}\n</question>`;
  const messages = [{ role: 'user', content: head }];
  for (let turn = 0; turn < 5; turn++) {
    const j = await call({ messages }, c);
    const blocks = j.content || [];
    const uses = blocks.filter((b) => b.type === 'tool_use');
    if (j.stop_reason === 'tool_use' && uses.length) {
      messages.push({ role: 'assistant', content: blocks });
      messages.push({ role: 'user', content: uses.map((u) => ({ type: 'tool_result', tool_use_id: u.id, content: tools.run(u.name, u.input, seen).text })) });
      continue;
    }
    return { text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('').trim(), seen };
  }
  throw new Error('too many tool calls');
}

async function ask(question, mode = 'investor', opts = {}) {
  const c = { ...cfg(), ...(opts.config || {}) };
  mode = ['distributor', 'analyst'].includes(mode) ? mode : 'investor';
  const ctx = { page: opts.page || (opts.fund ? 'fund' : 'home'), fund: store.get(opts.fund) ? opts.fund : null };
  const q = String(question || '').trim().slice(0, 500), t0 = Date.now(), call = opts.callModel || callApi;
  let res, passages = [];
  const F0 = ctx.fund ? store.get(ctx.fund) : null;
  const sctx = { page: ctx.page, fund: ctx.fund, hasRecord: F0 ? store.hasRecord(F0) : undefined };
  const nir = (check) => base({ mode, answer: guard.NOT_IN_RECORD, notInRecord: true, suggestions: guard.suggest(q, sctx), check });
  if (!c.enabled) res = base({ mode, disabled: true, answer: 'The assistant is switched off. The documents are still available.' });
  else if (!q) res = base({ mode, answer: "Type a question about a fund's rules or receipts.", suggestions: guard.suggest('', sctx) });
  else {
    const cat = guard.classify(q, mode);
    if (cat) res = base({ mode, refused: true, category: cat, answer: guard.refusalText(cat), suggestions: guard.suggest(q, sctx) });
    else {
      const named = corpus.mentioned(q).slice(0, mode === 'analyst' ? 4 : 2);
      const funds = named.length ? named : ctx.fund ? [ctx.fund] : null;
      const useAI = !!c.key && !opts.forceDemo;
      const single = funds && funds.length === 1 ? store.get(funds[0]) : null;
      if (LISTQ.test(q) && !single) {
        const d = listAnswer(); passages = d.ids.map((id) => corpus.get(id));
        const chk = guard.postCheck(d.answer, passages);
        res = chk.ok ? base({ mode, answer: d.answer, sources: withSources(d.ids), check: chk, engine: 'demo' }) : nir(chk);
      } else if (single && !store.hasRecord(single) && PROCESSY.test(q)) {
        const ch = corpus.chunksOf(single.id, 'factsheet').find((x) => x.section === 'Process record');
        res = base({ mode, answer: `${NO_REC}[${ch.id}] ${single.fund.name} (illustrative) publishes only its factsheet[${ch.id}].`.replace(/\.\[/, '[').replace(/\]\s/, '] '), sources: withSources([ch.id]), engine: 'demo' });
        res.answer = `This fund publishes no rulebook or monthly receipt, so its process cannot be checked here [${ch.id}].`;
        passages = [ch];
      } else {
        const { hits, terms, month } = corpus.search(q, { k: 5, funds, factsheetsOnly: !funds });
        const best = hits[0], cov = best ? corpus.coverage(terms, hits.slice(0, 3).map((h) => h.chunk)) : 0;
        const followMonth = !!month && single && (FOLLOW.test(q) || cov >= 0.45) && !!corpus.get(`${single.id}/receipt-${month}#1`);
        const yrs = q.match(/\b(?:19|20)\d\d\b/g) || [], yrMiss = yrs.some((y) => !hits.slice(0, 3).some((h) => h.chunk.text.includes(y)));
        const topCov = best ? corpus.coverage(terms, [best.chunk]) : 0;
        if (!best || yrMiss || (!followMonth && topCov < 0.38) || (!followMonth && cov < (useAI ? AI_COVERAGE : DEMO_COVERAGE))) res = nir({ ok: true, reason: 'low-coverage', coverage: +cov.toFixed(2) });
        else if (!useAI) {
          const d = demoAnswer(q, hits, month, funds); passages = [corpus.get(d.ids[0])];
          const chk = guard.postCheck(d.answer, passages);
          res = chk.ok ? base({ mode, answer: d.answer, sources: withSources(d.ids), related: withSources(d.related), check: chk, engine: 'demo' }) : nir(chk);
        } else {
          const chosen = new Map();
          if (month && single) for (const ch of corpus.chunksOf(single.id, `receipt-${month}`)) chosen.set(ch.id, ch);
          for (const h of hits) { if (chosen.size >= 8) break; chosen.set(h.chunk.id, h.chunk); }
          passages = [...chosen.values()]; let out;
          try { out = await aiAnswer(q, mode, ctx, passages, c, call); } catch (e) {
            const d = demoAnswer(q, hits, month, funds); passages = [corpus.get(d.ids[0])];
            res = base({ mode, answer: d.answer, sources: withSources(d.ids), related: withSources(d.related), check: { ok: true, fallback: 'model-error: ' + e.message }, engine: 'demo-fallback' });
          }
          if (!res) {
            const text = out.text, ref = text.match(/^REFUSE:\s*(\w+)/i); passages = [...out.seen.values()];
            if (/^NOT_IN_RECORD\b/i.test(text)) res = nir({ ok: true, reason: 'model-said-not-in-record' });
            else if (ref) { const k = guard.REFUSALS[ref[1].toLowerCase()] ? ref[1].toLowerCase() : 'advice'; res = base({ mode, refused: true, category: k, answer: guard.refusalText(k), suggestions: guard.suggest(q, sctx), engine: 'ai' }); }
            else {
              const chk = guard.postCheck(text, passages);
              if (chk.ok) { const norm = guard.normalise(text).trim(); res = base({ mode, answer: norm, sources: withSources(guard.citedIds(norm)), check: chk, engine: 'ai' }); } else res = nir(chk);
            }
          }
        }
      }
    }
  }
  if (guard.hasBanned(res.answer)) res = nir({ ok: false, reason: 'banned-word-final' });
  if (/fall|drop|drawdown|decline|crash/i.test(q) && !res.refused && !res.notInRecord && !res.disabled) res.showFalls = true;
  res.mode = mode; res.scope = ctx.fund;
  if (!opts.noLog && q) appendLog('assistant.jsonl', { time: new Date().toISOString(), mode, page: ctx.page, fund: ctx.fund, engine: res.engine || (res.refused ? 'rules' : 'none'), question: redact(q), passages: passages.map((p) => p.id), answer: res.answer, refusal: !!res.refused, notInRecord: !!res.notInRecord, check: res.check ? (res.check.ok ? 'ok' : res.check.reason) : null, ms: Date.now() - t0 });
  return res;
}
const status = () => { const c = cfg(); return { enabled: c.enabled, aiMode: !!c.key, model: c.model }; };
module.exports = { ask, status, appendLog, redact, cfg, setEnabled };
