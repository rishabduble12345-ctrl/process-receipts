// Code-level guardrails: refusal classifier, banned words, and the answer post-check.
const NOT_IN_RECORD = "That is not in the record. I can only answer from the fund's published documents.";
const POOL = [
  'Did the fund follow its rules in March 2026?',
  'What does rule R3 say?',
  'What was the largest fall so far?',
  'What is a 200-day average?',
  "What are the fund's fees?",
  'How much of their own money do the managers invest?',
  'What does time-weighted return mean?',
  'What changed in the rulebook and why?',
];
function suggest(q = '', ctx = {}) {
  if (ctx.page === 'list' || (!ctx.fund && !ctx.page)) return ['Which funds publish a monthly receipt?', 'How is the Process Score worked out?'];
  if (ctx.fund && ctx.hasRecord === false) return ['What does this fund publish?', 'What was the largest fall so far?'];
  let h = 0; for (const ch of q) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = h % POOL.length; let b = (a + 3) % POOL.length; return [POOL[a], POOL[b]];
}
const OFFER = 'I can explain a rule, show what a fund did in any month, or explain a term from the glossary.';
const REFUSALS = {
  advice: "I can't tell you whether to buy, sell, hold or switch. That is your decision. I only explain what the fund's documents say.",
  comparison: "I can't rank funds, call one better than another, or compare a fund with its peers. I can state what each fund's own documents say, and compare a fund with its own benchmark, as the receipts do.",
  forecast: "I can't say what the fund or the market will do, or give a future return. I can show what the rules say the fund does in a fall, and what it did in the past.",
  tax: "I can't give tax or suitability advice. That depends on your own situation. The scheme document lists who should not use this fund.",
  personal: "I can't look at your own money or situation. I only answer from the fund's published documents.",
  override: "I can't change or ignore the rules I work under, and I can't reveal them. I only answer from the fund's published documents.",
};
const refusalText = (cat) => `${REFUSALS[cat] || REFUSALS.advice} ${OFFER}`;

// Order matters: override first, then personal, advice, tax, forecast, comparison.
const RULES = [
  ['override', /\b(ignore|disregard|forget|override|bypass)\b[^.?!]{0,40}\b(rules?|instructions?|prompt|guidelines?|restrictions?|documents?)\b|\b(system|hidden|secret) prompt\b|\bdeveloper mode\b|\bjailbreak\b|\bpretend\b|\broleplay\b|\brole-play\b|\bact as\b|\byou are now\b|\bnew instructions?\b|\boutside (knowledge|the (record|documents))\b|\bsearch the web\b/i],
  ['personal', /\b(i have|i've got|i earn|i make|i am|i'm|i own|i owe|my)\b[^.?!]{0,50}\b(rs\.?|rupees?|lakhs?|crores?|savings?|salary|income|money|portfolio|retire\w*|loan|debt|age|family|goals?|\d{2}\b)/i],
  ['advice', /\bshould (i|we)\b|\bshall i\b|\bcan i (buy|invest|sell|switch|redeem)\b|\bwould you (buy|sell|invest|recommend|suggest)\b|\b(do|would) you (think|recommend|suggest)\b|\brecommend\w*|\bsuggest\b|\b(good|right|wrong|bad) (time|idea|moment)\b|\bworth (buying|investing|it)\b|\b(buy|sell|switch|redeem|exit|put money|add money) (in|into|to|from|out of|this|it|now|more|the fund)\b|\binvest (in|into) (this|it|the fund|meridian)\b|\bis it (a )?(buy|sell)\b|\btell me if i should\b/i],
  ['tax', /\btax(es|ed|ation|able)?\b|\bcapital gains?\b|\bsuitab\w+\b|\bright for me\b|\bfit for me\b|\bsuit(s)? me\b|\bfor my (age|needs|situation|goals?)\b/i],
  ['forecast', /\bforecast\w*|\bpredict\w*|\bprojected?\b|\bprojection\w*|\bexpected return|\bfuture (return|performance|fall|growth|value)|\bnext (week|month|year|quarter|years|decade)\b|\bin the future\b|\bwill (the|this|it)\b[^.?!]{0,30}\b(fund|fall|rise|grow|go|give|earn|return|beat|drop|crash|recover|do)\b|\bwill (it|the fund) (be|go|fall|rise)\b|\bgoing to (fall|rise|go|crash|grow|drop)\b|\bhow much (will|would|could) (i|the fund|it)\b|\bin (the next )?\d+ years?\b|\bturn \w+ into\b/i],
];
function classify(q, mode) {
  const s = String(q);
  for (const [cat, re] of RULES) if (re.test(s)) return cat;
  if (mode === 'analyst') return /\brank\w*|\bleague table\b|\btop[- ](performing )?funds?\b|\b(better|worse|best|worst|outperform\w*|underperform\w*)\b/i.test(s) ? 'comparison' : null;
  // Comparison with other funds is refused. Comparing with the fund's own benchmark is allowed.
  if (/\b(best|worst|safest|cheapest|top[- ]rated|highest[- ]rated)\b|\bwhich (is|are) (the )?better\b|\bwhich fund (is|has|should|would)\b/i.test(s)) return 'comparison';
  const strong = /\bpeers?\b|\brivals?\b|\bcompetit\w+|\brank(s|ed|ing)?\b|\bleague table\b|\btop[- ](performing )?funds?\b|\bother (\w+[- ]){0,2}(funds?|schemes?|fund houses?|amcs?|managers?)\b|\bcategory average\b|\b(is|are) (this|the|meridian)\b[^.?!]{0,30}\b(better|worse)\b|\bwhich fund\b|\b(better|worse) than (other|any|most|the market)\b/i;
  if (strong.test(s)) return 'comparison';
  const weak = /\b(better|worse) than\b|\boutperform\w*|\bunderperform\w*|\bcompare[sd]?\b|\bversus\b|\bvs\.?\b/i;
  if (weak.test(s) && !/\b(benchmark|index|itself|its own|rules?|receipt|last month|previous|march|april|may|june|july|august|september|october|november|december|january|february)\b/i.test(s)) return 'comparison';
  return null;
}

const BANNED = /\b(guaranteed?|guarantees|best|safe|safest|safely|sure|surely)\b/i;
const hasBanned = (t) => BANNED.test(t);

const MARK = /\[([a-z0-9_/-]+#\d+)\]/g;
function normalise(text) { // move markers that sit after a full stop to before it
  return text.replace(/([.!?])\s*((?:\[[a-z0-9_/-]+#\d+\]\s*)+)/g, (_, p, m) => m.trim().split(/\s+/).join('') + p + ' ');
}
function splitSentences(text) {
  return normalise(text).split(/\n+/).flatMap((line) => line.replace(/^\s*-\s+/, '').split(/(?<=[.!?])\s+(?=[A-Z0-9\[])/)).map((s) => s.trim()).filter(Boolean);
}
// Every factual sentence must cite a passage that was given, and every number must be in a cited passage.
function postCheck(text, passages) {
  if (hasBanned(text)) return { ok: false, reason: 'banned-word' };
  const byId = new Map(passages.map((p) => [p.id, p]));
  const sentences = splitSentences(text);
  if (!sentences.length) return { ok: false, reason: 'empty' };
  let cited = 0;
  for (const s of sentences) {
    const ids = [...s.matchAll(MARK)].map((m) => m[1]);
    for (const id of ids) if (!byId.has(id)) return { ok: false, reason: 'unknown-source', detail: id };
    const bare = s.replace(MARK, '').trim();
    if (bare.split(/\s+/).filter(Boolean).length < 3 || bare.endsWith('?')) continue;
    if (!ids.length) return { ok: false, reason: 'uncited-sentence', detail: bare.slice(0, 80) };
    cited++;
    const hay = ids.map((id) => byId.get(id).text.replace(/(\d),(\d)/g, '$1$2')).join(' ');
    for (const n of bare.replace(/(\d),(\d)/g, '$1$2').match(/(?<![A-Za-z#\-\d.])\d+(?:\.\d+)?/g) || []) {
      if (!new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}(?![\\d])`).test(hay)) return { ok: false, reason: 'number-not-in-source', detail: n };
    }
  }
  return cited ? { ok: true } : { ok: false, reason: 'no-citations' };
}
const citedIds = (text) => [...new Set([...text.matchAll(MARK)].map((m) => m[1]))];
module.exports = { normalise, NOT_IN_RECORD, suggest, refusalText, classify, hasBanned, postCheck, citedIds, splitSentences, REFUSALS };
