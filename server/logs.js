// Reads the anonymous assistant and lab logs for the Team console.
const fs = require('fs'), path = require('path');
const store = require('./store'), assistant = require('./assistant');
const LOG = path.join(__dirname, '..', 'logs');
const read = (f) => { try { return fs.readFileSync(path.join(LOG, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
function assistantStats() {
  const a = read('assistant.jsonl'), rep = read('reports.jsonl');
  return { total: a.length, refused: a.filter((x) => x.refusal).length, nir: a.filter((x) => x.notInRecord).length, postFail: a.filter((x) => x.check && x.check !== 'ok' && !x.refusal).length, reports: rep.length, enabled: assistant.status().enabled, sample: a.filter((x) => !x.refusal).slice(-4).reverse(), reportItems: rep.slice(-3).reverse() };
}
function labStats() {
  const L = store.state.lab, screens = L.reduce((n, s) => n + s.picks.length, 0), picked = L.reduce((n, s) => n + s.picks.filter((p) => p.pickedRecord).length, 0), rate = screens ? picked / screens * 100 : 0;
  return { sessions: L.length, screens, picked, rate, lift: rate - 100 / 3 };
}
module.exports = { assistantStats, labStats };
