// Team console (demo): month builder, rule engine, reasons, sign-off and publish. All server-side so the rules cannot be skipped.
const store = require('./store'), corpus = require('./corpus'), guard = require('./guard'), assistant = require('./assistant');
const Rules = require('../shared/rules'), M = require('../shared/metrics'), V = require('../shared/views');
const { esc, icon, chip } = V;
const FORECAST = /\b(will (rise|fall|grow|return|recover|gain)|forecast\w*|expected return|projected|projection|next (month|year|quarter)|going forward)\b/i;
const STAGES = [['draft', 'Draft'], ['manager', 'Manager review'], ['compliance', 'Compliance review'], ['published', 'Published']];
const keyOf = (f, m) => `${f}|${m}`;
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

function buildable() { // funds with a rulebook and monthly facts, and which months are still unpublished
  return store.all().filter((F) => F.rulebook && Object.keys(F.facts).length).map((F) => ({ id: F.id, name: F.fund.name, pending: F.pending.slice(), published: F.receipts.map((r) => r.month) }));
}
function getDraft(fund, month) {
  const k = keyOf(fund, month), D = store.state.drafts;
  if (!D[k]) D[k] = { fund, month, reasons: {}, ai: {}, stage: 'draft', signoffs: {}, log: [{ at: now(), who: 'System', what: 'Month loaded from holdings and market-breadth data. Rule engine ran.' }] };
  return D[k];
}
const rawRows = (F, month) => Rules.evaluate(F.facts[month], F.rulebook, month, F.returns);
function view(fund, month) {
  const F = store.get(fund); if (!F || !F.rulebook || !F.facts[month]) return null;
  const published = F.receipts.find((r) => r.month === month), pubByConsole = !!store.state.published[keyOf(fund, month)];
  const d = getDraft(fund, month), raw = rawRows(F, month);
  const reasons = published ? Object.fromEntries(published.rules.filter((x) => x.reason).map((x) => [x.id, x.reason])) : d.reasons;
  const receipt = published || store.buildReceipt(F, month, reasons);
  const gaps = raw.filter((x) => x.status === 'off');
  const missing = gaps.filter((g) => !(reasons[g.id] || '').trim()).map((g) => g.id);
  const text = receipt.rules.map((x) => `${x.said} ${x.did} ${x.reason || ''}`).join(' ');
  const checks = [
    { id: 'words', label: 'No banned words (guaranteed, best, safe, sure)', ok: !guard.hasBanned(text) },
    { id: 'forecast', label: 'No forecast language in reasons', ok: !FORECAST.test(Object.values(reasons).join(' ')) },
    { id: 'tie', label: "Every number ties to the month's data", ok: receipt.rules.every((x, i) => x.did === raw[i].did && x.said === raw[i].said) },
    { id: 'reasons', label: 'Every gap has a written reason', ok: !missing.length, detail: missing.length ? `Missing: ${missing.join(', ')}` : '' },
    { id: 'check', label: "The independent checker's last finding is present", ok: !!F.fund.independentChecker, warn: true, detail: F.fund.independentChecker ? '' : 'No independent check is published for this fund. This does not block publishing.' },
  ];
  const stage = published ? 'published' : d.stage;
  return { F, d, raw, receipt, reasons, gaps, missing, checks, stage, published: !!published, withdrawable: pubByConsole };
}
function draftReason(row, F, month) {
  return `Draft, needs manager review. In ${Rules.monthLabel(month)} the rule said: ${row.said} ${row.did} The gap was ${row.gapText}. [Manager: explain what caused the gap and what the fund did about it.]`;
}
async function aiDraft(row, F, month) {
  const c = assistant.cfg(); if (!c.key) return draftReason(row, F, month);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': c.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: c.model, max_tokens: 220, temperature: 0, system: 'You draft one short, plain-language reason for a gap in a fund receipt, using only the facts given. Do not invent causes: write "[Manager: confirm cause]" where the cause is unknown. No forecasts. Never use the words guaranteed, best, safe or sure.', messages: [{ role: 'user', content: `Rule ${row.id} ${row.title}. Said: ${row.said} Did: ${row.did} Gap: ${row.gapText}.` }] }) });
    const j = await r.json(); const t = (j.content || []).map((b) => b.text || '').join('').trim();
    return t && !guard.hasBanned(t) ? 'Draft, needs manager review. ' + t : draftReason(row, F, month);
  } catch (e) { return draftReason(row, F, month); }
}
async function act(body) {
  const { fund, month, action } = body, v = view(fund, month);
  if (!v) return { error: 'Unknown fund or month.' };
  const { F, d } = v;
  if (v.published && action !== 'withdraw') return { error: 'This receipt is already published.' };
  const log = (who, what) => d.log.push({ at: now(), who, what });
  const resetSign = () => { if (d.signoffs.manager || d.signoffs.compliance || d.stage !== 'draft') { d.signoffs = {}; d.stage = 'draft'; log('System', 'Reasons changed. Sign-offs cleared and the receipt returned to Draft.'); } };
  const P = F.fund.people;
  if (action === 'reason') { const t = String(body.text || '').slice(0, 800); if (t !== (d.reasons[body.rule] || '')) resetSign(); d.reasons[body.rule] = t; delete d.ai[body.rule]; log('Operations', `Reason for ${body.rule} saved.`); }
  else if (action === 'ai-draft') { const row = v.raw.find((x) => x.id === body.rule && x.status === 'off'); if (!row) return { error: 'That rule has no gap to explain.' }; resetSign(); d.reasons[row.id] = await aiDraft(row, F, month); d.ai[row.id] = true; log('Assistant', `Draft reason for ${row.id} proposed. Needs manager review.`); }
  else if (action === 'submit') { if (d.stage !== 'draft') return { error: 'Already submitted.' }; d.stage = 'manager'; log('Operations', 'Sent to manager review.'); }
  else if (action === 'sign-manager') { if (d.stage !== 'manager') return { error: 'Send the receipt to manager review first.' }; if (Object.keys(d.ai).length) return { error: 'A reason is still an AI draft. Edit and save it first.' }; d.signoffs.manager = { by: P.leadManager, at: now() }; d.stage = 'compliance'; log(P.leadManager, 'Manager sign-off.'); }
  else if (action === 'sign-compliance') { if (d.stage !== 'compliance') return { error: 'The manager must sign first.' }; d.signoffs.compliance = { by: P.complianceHead, at: now() }; log(P.complianceHead, 'Compliance sign-off.'); }
  else if (action === 'publish') {
    const errs = [];
    if (v.missing.length) errs.push(`Every gap needs a written reason. Missing: ${v.missing.join(', ')}.`);
    if (!d.signoffs.manager) errs.push('The fund manager has not signed.');
    if (!d.signoffs.compliance) errs.push('The compliance head has not signed.');
    errs.push(...v.checks.filter((c) => !c.ok && !c.warn && c.id !== 'reasons').map((c) => `Check failed: ${c.label}.`));
    if (errs.length) return { error: 'Cannot publish. ' + errs.join(' '), blocked: errs };
    const r = v.receipt; F.receipts.push(r); F.receipts.sort((a, b) => a.month.localeCompare(b.month)); F.pending = F.pending.filter((m) => m !== month);
    store.state.published[keyOf(fund, month)] = r; d.stage = 'published'; log('System', "Published. The receipt is now on the fund page, in the feeds and in the assistant's record.");
    F.docIds = require('../shared/docgen').buildDocs(F).map((x) => x.id).concat(['glossary']); corpus.reload();
  } else if (action === 'withdraw') {
    const k = keyOf(fund, month); if (!store.state.published[k]) return { error: 'Only receipts published from this console can be withdrawn.' };
    delete store.state.published[k]; F.receipts = F.receipts.filter((r) => r.month !== month); F.pending.push(month); F.pending.sort(); delete store.state.drafts[k]; corpus.reload();
  }
  store.saveState();
  return { ok: true };
}

function builderHtml(fund, month) {
  const list = buildable(), cur = list.find((x) => x.id === fund) || list[0];
  const m = month && (cur.pending.includes(month) || cur.published.includes(month)) ? month : (cur.pending[0] || cur.published[cur.published.length - 1]);
  const v = view(cur.id, m), F = v.F, D = { ...F };
  const opts = (arr, sel) => arr.map((x) => `<option value="${esc(x.v)}"${x.v === sel ? ' selected' : ''}>${esc(x.t)}</option>`).join('');
  const months = [...cur.pending.map((x) => ({ v: x, t: `${Rules.monthLabel(x)} · not published` })), ...cur.published.slice().reverse().map((x) => ({ v: x, t: `${Rules.monthLabel(x)} · published` }))];
  const stageIdx = STAGES.findIndex((s) => s[0] === v.stage), d = v.d, ro = v.published ? ' readonly' : '';
  return `<div class="cb" data-fund="${cur.id}" data-month="${m}">
  <div class="cb-pick"><label>Fund<select id="cb-fund">${opts(list.map((x) => ({ v: x.id, t: x.name })), cur.id)}</select></label><label>Month<select id="cb-month">${opts(months, m)}</select></label></div>
  <ol class="stages" aria-label="Sign-off workflow">${STAGES.map(([id, l], i) => `<li class="${i < stageIdx ? 'done' : i === stageIdx ? 'cur' : ''}"><span>${i + 1}</span>${l}</li>`).join('')}</ol>
  <div class="cb-grid"><div><h4>1. Data in, rule engine out</h4><p class="muted small">Holdings and market breadth for ${Rules.monthLabel(m)}${F.facts[m].breadth !== undefined ? ` (breadth ${F.facts[m].breadth}%)` : ''}. The engine computed each rule. Statuses are never typed by hand.</p>
    <div class="cb-rules">${v.receipt.rules.map((x) => { const raw = v.raw.find((r) => r.id === x.id), gap = raw.status === 'off';
      return `<div class="cb-rule s-${x.status}"><div class="cb-rh"><span class="rid">${x.id}</span><b>${esc(x.title)}</b>${chip(x.status)}</div><p class="small">${esc(x.did)} ${x.gap ? `<span class="rr-gap">Gap: ${esc(x.gapText)}.</span>` : ''}</p>
      ${gap ? `<label class="small" for="rs-${x.id}">Reason in writing (required for a gap)</label><textarea id="rs-${x.id}" data-rule="${x.id}" rows="4" maxlength="800"${ro}>${esc(v.reasons[x.id] || '')}</textarea>${v.published ? '' : `<div class="cb-btns"><button class="btn ghost sm" type="button" data-act="reason" data-rule="${x.id}">Save reason</button><button class="btn ghost sm" type="button" data-act="ai-draft" data-rule="${x.id}">${icon('chat')}AI draft</button></div>`}${d.ai[x.id] ? '<p class="small draftflag">Draft, needs manager review. Edit and save before signing.</p>' : ''}` : ''}</div>`; }).join('')}</div></div>
  <div><h4>2. Checks</h4><ul class="checks">${v.checks.map((c) => `<li class="${c.ok ? 'ok' : c.warn ? 'warn' : 'bad'}">${icon(c.ok ? 'check' : 'alert')}<span>${esc(c.label)}${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</span></li>`).join('')}</ul>
    <h4>3. Sign-off and publish</h4><ul class="signs"><li>${icon(d.signoffs.manager || v.published ? 'check' : 'clock')}<span>Fund manager, ${esc(F.fund.people.leadManager)}<small>${v.published ? 'Signed' : d.signoffs.manager ? 'Signed ' + d.signoffs.manager.at : 'Not signed'}</small></span></li><li>${icon(d.signoffs.compliance || v.published ? 'check' : 'clock')}<span>Compliance head, ${esc(F.fund.people.complianceHead)}<small>${v.published ? 'Signed' : d.signoffs.compliance ? 'Signed ' + d.signoffs.compliance.at : 'Not signed'}</small></span></li></ul>
    ${v.published ? `<p class="notice ok">Published. <a href="/funds/${F.id}?tab=receipt&amp;m=${m}#fund-body">See it on the fund page</a>.</p>${v.withdrawable ? '<button class="btn ghost sm" type="button" data-act="withdraw">Withdraw (demo reset)</button>' : ''}` : `<div class="cb-btns col"><button class="btn ghost" type="button" data-act="submit"${d.stage !== 'draft' ? ' disabled' : ''}>Send to manager review</button><button class="btn ghost" type="button" data-act="sign-manager"${d.stage !== 'manager' ? ' disabled' : ''}>Manager signs</button><button class="btn ghost" type="button" data-act="sign-compliance"${d.stage !== 'compliance' || d.signoffs.compliance ? ' disabled' : ''}>Compliance signs</button><button class="btn primary" type="button" data-act="publish">Publish receipt</button></div><p class="small muted">Publishing is blocked until every gap has a reason and both people have signed.</p>`}
    <div id="cb-msg" class="notice err" role="alert" hidden></div><h4>Activity</h4><ul class="actlog">${d.log.slice(-6).reverse().map((l) => `<li><b>${esc(l.who)}</b> ${esc(l.what)}<small>${l.at}</small></li>`).join('')}</ul></div></div>
  <details class="cb-prev" ${v.published ? '' : 'open'}><summary>Preview of the receipt as it would appear</summary>${V.receiptDoc(D, m, { receipt: v.receipt })}</details></div>`;
}
module.exports = { buildable, act, builderHtml, view, STAGES };
