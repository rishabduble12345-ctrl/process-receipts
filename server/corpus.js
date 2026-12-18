// The corpus: every fund's published documents plus shared site pages, chunked by section and ranked with BM25.
const store = require('./store'), docgen = require('../shared/docgen');

const STOP = new Set(('a an and are as at be but by can could did do does for from had has have how i if in is it its me my of on or our please s so tell than that the their them there these they this to was we were what when where which who why will with would you your about any all also been being both each get got into just like made make many more most much no not now one only other out over said same say she should some such then up very want way well while fund funds').split(' '));
function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}
const tokenize = (t) => (String(t).toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);
const queryTerms = (q) => [...new Set((String(q).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !STOP.has(w)).map(stem))];

let IDX;
function load() {
  const chunks = [], docs = [];
  const add = (scope, d) => {
    docs.push({ id: `${scope}/${d.id}`, scope, doc: d.id, title: d.title });
    let cur = null, n = 0;
    for (const line of d.md.split('\n')) {
      if (line.startsWith('## ')) { n++; cur = { id: `${scope}/${d.id}#${n}`, fund: scope === 'site' ? null : scope, scope, doc: d.id, docTitle: d.title, section: line.slice(3).trim(), body: [] }; chunks.push(cur); }
      else if (cur && !line.startsWith('# ')) cur.body.push(line);
    }
  };
  const rows = store.list();
  for (const F of store.all()) for (const d of docgen.buildDocs(F)) add(F.id, d);
  for (const d of docgen.siteDocs(rows)) add('site', d);
  for (const c of chunks) {
    c.text = c.body.join(' ').replace(/\s+/g, ' ').trim(); delete c.body;
    const fname = c.fund ? store.get(c.fund).fund.name : '';
    c.label = `${fname ? fname + ' · ' : ''}${c.docTitle} · ${c.section}`;
    c.tokens = tokenize(`${c.section} ${c.section} ${c.docTitle} ${c.text}`);
    c.tf = {}; for (const t of c.tokens) c.tf[t] = (c.tf[t] || 0) + 1;
    c.month = (c.doc.match(/^receipt-(\d{4}-\d{2})$/) || [])[1] || null;
  }
  const N = chunks.length, df = {};
  for (const c of chunks) for (const t of Object.keys(c.tf)) df[t] = (df[t] || 0) + 1;
  const avgLen = chunks.reduce((a, c) => a + c.tokens.length, 0) / N;
  const idf = (t) => Math.log(1 + (N - (df[t] || 0) + 0.5) / ((df[t] || 0) + 0.5));
  IDX = { docs, chunks, N, df, avgLen, idf, byId: Object.fromEntries(chunks.map((c) => [c.id, c])) };
}
load();
const reload = load;

const MONTH_NAMES = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const monthsOf = (fund) => IDX.docs.filter((d) => d.scope === fund).map((d) => (d.doc.match(/^receipt-(\d{4}-\d{2})$/) || [])[1]).filter(Boolean).sort();
function detectMonth(q, fund) {
  const s = String(q).toLowerCase(), months = fund ? monthsOf(fund) : [];
  if (!months.length) return null;
  if (/\b(this|latest|current|last|most recent) month\b|\blatest receipt\b/.test(s)) return months[months.length - 1];
  let num = null;
  for (const m of s.match(/[a-z]+/g) || []) if (MONTH_NAMES[m]) { num = MONTH_NAMES[m]; break; }
  if (!num && (/\b(in|for|during|of)\s+may\b|\bmay\s+20\d\d\b|\bmay receipt\b/.test(s))) num = 5;
  if (!num) return null;
  const yr = (s.match(/\b(20\d\d)\b/) || [])[1];
  const hit = months.filter((m) => Number(m.slice(5)) === num && (!yr || m.startsWith(yr)));
  return hit[hit.length - 1] || null;
}
// Funds named in a question ("Steady Allocator", "meridian-liquid", "Northwind Mid Cap").
function mentioned(q) {
  const s = String(q).toLowerCase();
  return store.all().filter((F) => { const n = F.fund.name.toLowerCase(); return s.includes(n) || s.includes(F.id.replace(/-/g, ' ')) || (n.split(' ').slice(1).join(' ').length > 8 && s.includes(n.split(' ').slice(1).join(' '))); }).map((F) => F.id);
}

// scope: { funds: [ids] | null (all), site: true }. Receipts rank lower unless the question is about a month or a receipt.
function search(query, { k = 5, funds = null, site = true, factsheetsOnly = false } = {}) {
  const terms = queryTerms(query), month = funds && funds.length === 1 ? detectMonth(query, funds[0]) : null;
  const wantsReceipt = !!month || /receipt|gap|off rule|near edge|on rule/i.test(query);
  const { chunks, avgLen, idf } = IDX, k1 = 1.4, b = 0.75;
  const rid = (String(query).match(/\bR([1-9])\b/i) || [])[1];
  const pool = chunks.filter((c) => (c.scope === 'site' && c.doc === 'funds' && funds && !/\b(funds|houses?|platform|list)\b/i.test(query)) ? false : (c.fund ? (!funds || funds.includes(c.fund)) && (!factsheetsOnly || c.doc === 'factsheet') : site));
  const scored = pool.map((c) => {
    let s = 0;
    for (const t of terms) { const f = c.tf[t] || 0; if (f) s += idf(t) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.tokens.length / avgLen)); }
    if (c.doc === 'change-log' && /\b(chang|amend|updat|revis|alter)\w*|\bhistory\b/i.test(query)) s *= 2.2;
    if (c.doc === 'investor-letter' && /\b(letter|past falls?|the fall)\b/i.test(query)) s *= 1.5;
    if (c.doc === 'funds' && /\b(which|list|funds|houses?)\b/i.test(query)) s *= 1.4;
    if (rid && new RegExp('^R' + rid + ' ').test(c.section)) s *= c.doc === 'rulebook' ? 3 : c.month ? 1.6 : 1;
    if (c.month) s *= month ? (c.month === month ? 3 : 0.5) : (wantsReceipt ? 0.9 : 0.6);
    return { chunk: c, score: s };
  }).filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score);
  return { hits: scored.slice(0, k), terms, month };
}
function coverage(terms, chunks) {
  chunks = [].concat(chunks); if (!terms.length) return 0;
  let all = 0, hit = 0;
  for (const t of terms) { const w = IDX.idf(t) + 0.2; all += w; if (chunks.some((c) => c.tf[t])) hit += w; }
  return hit / all;
}
const get = (id) => IDX.byId[id] || null;
const chunksOf = (fund, doc) => IDX.chunks.filter((c) => c.fund === fund && (!doc || c.doc === doc));
const siteChunks = (doc) => IDX.chunks.filter((c) => c.scope === 'site' && (!doc || c.doc === doc));
const publicDocs = (fund) => IDX.docs.filter((d) => d.scope === fund).map((d) => ({ id: d.id, doc: d.doc, title: d.title, sections: IDX.chunks.filter((c) => c.scope === fund && c.doc === d.doc).map((c) => ({ id: c.id, section: c.section })) }));
module.exports = { search, coverage, get, detectMonth, mentioned, publicDocs, reload, chunksOf, siteChunks, chunks: () => IDX.chunks, queryTerms };
