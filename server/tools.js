// Tools the model can call. Each one reads the published record and returns passages with ids, so
// every number the assistant quotes comes from the same data the pages show.
const corpus = require('./corpus'), store = require('./store');
const pub = (c) => ({ id: c.id, label: c.label, text: c.text });
const byDoc = (fund, doc, filter) => corpus.chunksOf(fund, doc).filter(filter || (() => true));
const need = (id) => { const F = store.get(id); if (!F) throw new Error(`Unknown fund "${id}". Known ids: ${store.ORDER.join(', ')}`); return F; };

const DEFS = [
  { name: 'get_fund', description: "A fund's factsheet and key facts: house, category, size, fees, returns (past), largest fall, process record.", input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'get_receipt', description: "A fund's published receipt for one month (YYYY-MM): what each rule said, what the fund did, gaps and reasons.", input_schema: { type: 'object', properties: { id: { type: 'string' }, month: { type: 'string' } }, required: ['id', 'month'] } },
  { name: 'get_rule_status', description: "What one rule (R1 to R5) said and what the fund did in one month, with the rule's own text.", input_schema: { type: 'object', properties: { id: { type: 'string' }, rule: { type: 'string' }, month: { type: 'string' } }, required: ['id', 'rule', 'month'] } },
  { name: 'get_ledger', description: "Fund return next to investor return, if the fund publishes an investor-return ledger.", input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'get_drawdown', description: "The largest fall so far, its dates and recovery, and the investor letter about it if there is one.", input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'search_docs', description: "Search one fund's published documents (rulebook, change log, scheme document, receipts, letters).", input_schema: { type: 'object', properties: { id: { type: 'string' }, query: { type: 'string' } }, required: ['id', 'query'] } },
  { name: 'list_funds', description: 'Published facts for the funds on the platform. Optional filter: a house, a category or "record" for funds that publish a process record.', input_schema: { type: 'object', properties: { filter: { type: 'string' } } } },
];
const RUN = {
  get_fund: ({ id }) => { need(id); return [...byDoc(id, 'factsheet')]; },
  get_receipt: ({ id, month }) => { need(id); const r = byDoc(id, `receipt-${month}`); if (!r.length) return []; return r; },
  get_rule_status: ({ id, rule, month }) => { need(id); const rc = byDoc(id, `receipt-${month}`).filter((c) => c.section.startsWith(String(rule).toUpperCase() + ' ')); const rb = byDoc(id, 'rulebook').filter((c) => c.section.startsWith(String(rule).toUpperCase() + ' ')); return [...rc, ...rb]; },
  get_ledger: ({ id }) => { need(id); return byDoc(id, 'factsheet').filter((c) => /^Investor return/.test(c.section)); },
  get_drawdown: ({ id }) => { need(id); return [...byDoc(id, 'factsheet').filter((c) => /^Largest fall/.test(c.section)), ...byDoc(id, 'investor-letter')]; },
  search_docs: ({ id, query }) => { need(id); return corpus.search(query, { k: 4, funds: [id], site: false }).hits.map((h) => h.chunk); },
  list_funds: ({ filter = '' }) => { const f = String(filter).toLowerCase(), ids = store.list().filter((r) => !f || (f === 'record' ? r.hasRecord : (r.house + ' ' + r.category + ' ' + r.name).toLowerCase().includes(f))).map((r) => r.name); return corpus.siteChunks('funds').filter((c) => ids.includes(c.section)); },
};
// Runs a tool and returns { text, passages }. Errors are returned as text so the model can recover.
function run(name, input, seen) {
  try {
    if (!RUN[name]) return { text: `Unknown tool ${name}` };
    const chunks = RUN[name](input || {});
    chunks.forEach((c) => seen.set(c.id, c));
    return { text: chunks.length ? chunks.map((c) => `[${c.id}] (${c.label})\n${c.text}`).join('\n\n') : 'No published passage matches. If nothing in the record answers the question, reply NOT_IN_RECORD.' };
  } catch (e) { return { text: e.message }; }
}
module.exports = { DEFS, run, pub };
