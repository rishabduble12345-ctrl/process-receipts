// Loads /data/corpus, chunks it by document and section, and ranks passages with BM25.
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'data', 'corpus');

const STOP = new Set(('a an and are as at be but by can could did do does for from had has have how i if in is it its me my of on or our please s so tell than that the their them there these they this to was we were what when where which who why will with would you your about explain say says said show give know mean means meant fund funds meridian now').split(' '));
function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}
const tokenize = (t) => (String(t).toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);
const queryTerms = (q) => [...new Set((String(q).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !STOP.has(w)).map(stem))];

function load() {
  const chunks = [], docs = [];
  for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort()) {
    const id = file.replace(/\.md$/, '');
    const lines = fs.readFileSync(path.join(DIR, file), 'utf8').split('\n');
    const title = (lines.find((l) => l.startsWith('# ')) || '# ' + id).slice(2).trim();
    docs.push({ id, title, file });
    let cur = null, n = 0;
    for (const line of lines) {
      if (line.startsWith('## ')) { cur = { section: line.slice(3).trim(), body: [] }; n++; cur.id = `${id}#${n}`; cur.doc = id; cur.docTitle = title; chunks.push(cur); }
      else if (cur && !line.startsWith('# ')) cur.body.push(line);
    }
  }
  for (const c of chunks) {
    c.text = c.body.join(' ').replace(/\s+/g, ' ').trim(); delete c.body;
    c.label = `${c.docTitle} · ${c.section}`;
    c.tokens = tokenize(`${c.section} ${c.section} ${c.docTitle} ${c.text}`);
    c.tf = {}; for (const t of c.tokens) c.tf[t] = (c.tf[t] || 0) + 1;
    c.month = (c.doc.match(/^receipt-(\d{4}-\d{2})$/) || [])[1] || null;
  }
  const N = chunks.length, df = {};
  for (const c of chunks) for (const t of Object.keys(c.tf)) df[t] = (df[t] || 0) + 1;
  const avgLen = chunks.reduce((a, c) => a + c.tokens.length, 0) / N;
  const idf = (t) => Math.log(1 + (N - (df[t] || 0) + 0.5) / ((df[t] || 0) + 0.5));
  return { docs, chunks, N, df, avgLen, idf, byId: Object.fromEntries(chunks.map((c) => [c.id, c])) };
}
let IDX = load();
const reload = () => { IDX = load(); };

const MONTH_NAMES = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
function detectMonth(q) {
  const s = String(q).toLowerCase();
  const months = IDX.docs.map((d) => (d.id.match(/^receipt-(\d{4}-\d{2})$/) || [])[1]).filter(Boolean).sort();
  if (/\b(this|latest|current|last|most recent) month\b|\blatest receipt\b/.test(s)) return months[months.length - 1] || null;
  let num = null;
  for (const m of s.match(/[a-z]+/g) || []) if (MONTH_NAMES[m]) { num = MONTH_NAMES[m]; break; }
  if (!num && (/\b(in|for|during|of)\s+may\b|\bmay\s+20\d\d\b|\bmay receipt\b/.test(s))) num = 5;
  if (!num) return null;
  const yr = (s.match(/\b(20\d\d)\b/) || [])[1];
  const hit = months.filter((m) => Number(m.slice(5)) === num && (!yr || m.startsWith(yr)));
  return hit[hit.length - 1] || null;
}

// Rank passages. Receipts rank lower unless the question is about a month or a receipt.
function search(query, { k = 5 } = {}) {
  const terms = queryTerms(query), month = detectMonth(query);
  const wantsReceipt = !!month || /receipt|gap|off rule|near edge|on rule/i.test(query);
  const { chunks, avgLen, idf } = IDX, k1 = 1.4, b = 0.75;
  const scored = chunks.map((c) => {
    let s = 0;
    for (const t of terms) { const f = c.tf[t] || 0; if (f) s += idf(t) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.tokens.length / avgLen)); }
    if (c.doc === 'change-log' && /\b(chang|amend|updat|revis|alter)\w*|\bhistory\b/i.test(query)) s *= 2.2;
    if (c.doc === 'investor-letter' && /\b(letter|past falls?|the fall)\b/i.test(query)) s *= 1.5;
    if (c.month) s *= month ? (c.month === month ? 3 : 0.5) : (wantsReceipt ? 0.9 : 0.6);
    return { chunk: c, score: s };
  }).filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score);
  return { hits: scored.slice(0, k), terms, month };
}

// Weighted share of the question's meaningful words found in a passage (0 to 1).
function coverage(terms, chunks) {
  chunks = [].concat(chunks);
  if (!terms.length) return 0;
  let all = 0, hit = 0;
  for (const t of terms) { const w = IDX.idf(t) + 0.2; all += w; if (chunks.some((c) => c.tf[t])) hit += w; }
  return hit / all;
}
const get = (id) => IDX.byId[id] || null;
const publicDocs = () => IDX.docs.map((d) => ({ id: d.id, title: d.title, sections: IDX.chunks.filter((c) => c.doc === d.id).map((c) => ({ id: c.id, section: c.section })) }));
module.exports = { search, coverage, get, detectMonth, publicDocs, reload, chunks: () => IDX.chunks };
