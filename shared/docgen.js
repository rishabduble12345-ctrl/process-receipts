/* Writes each fund's published documents (the assistant's corpus) as Markdown, from the same data the pages use. */
const Rules = require('./rules'), M = require('./metrics');
const { f1, monthLabel } = Rules;
const sg = (n) => (n >= 0 ? '+' : '-') + f1(Math.abs(n)) + '%';
const STATUS = { on: 'On rule', near: 'Near edge', explained: 'Off rule, explained', off: 'Off rule' };
const dayName = (m) => monthLabel(m);

function cmpLines(F) {
  const r = F.returns.map((x) => x.fund), b = F.returns.map((x) => x.bench), c = F.returns.map((x) => x.cat), n = r.length, out = [];
  if (n >= 12) out.push(`Over the last 12 months the fund returned ${sg(M.cum(r, 12))}, its benchmark ${sg(M.cum(b, 12))} and its category average ${sg(M.cum(c, 12))}.`);
  if (n >= 36) out.push(`Over three years the fund returned ${sg(M.cagr(r, 3))} a year.`);
  if (n >= 60) out.push(`Over five years the fund returned ${sg(M.cagr(r, 5))} a year.`);
  if (n < 36) out.push('The fund is younger than three years, so it shows no three-year return and no star rating.');
  return out.join(' ');
}
function buildDocs(F) {
  const f = F.fund, P = f.people, rb = F.rulebook, rec = F.receipts, docs = [], add = (id, title, md) => docs.push({ id, title, md: md.trim() + '\n' });
  const record = !!(rb || rec.length), fall = f.largestFall;
  const own = f.managersOwnMoney ? f.managersOwnMoney.note : 'The fund does not publish how much of their own money the managers hold.';
  const fallTxt = fall.depthPct > 0
    ? `The largest fall so far was ${fall.depthPct}%, from the end of ${fall.peakMonthEnd ? monthLabel(fall.peakMonthEnd) : 'launch'} to the end of ${monthLabel(fall.lowMonthEnd)}. ${fall.recoveredMonthEnd ? `The fund was back to its earlier level by the end of ${monthLabel(fall.recoveredMonthEnd)}.` : 'The fund has not yet got back to its earlier level.'} These are past figures. A larger fall is possible.`
    : 'The fund has not fallen from a month-end high so far. That does not mean it cannot fall.';
  const led = F.ledger ? `Over the 12 months to November 2026 the fund returned ${sg(F.ledger.aggregate.fundReturnPct)}. The average investor return across ${F.ledger.aggregate.n} fictional investors was ${sg(F.ledger.aggregate.averageInvestorReturnPct)}, because investors added and removed money at different times. This is an illustration of method.` : 'This fund does not publish an investor-return ledger yet.';
  add('factsheet', 'Factsheet', `
# Factsheet
## Key facts
Name: ${f.name} (illustrative). Fund house: ${f.house}. Category: ${f.category}. Launched: ${f.launched}. Fund size: about Rs ${f.sizeCrore} crore as of ${f.sizeAsOf}. Benchmark: ${f.benchmark}. Risk level: ${f.risk}. Minimum investment: ${f.minInvestment}.

## Fees
Yearly fee: ${f.fees.yearlyFeePct}% of fund assets. Entry fee: ${f.fees.entryFee}. Exit fee: ${f.fees.exitFee}.

## Managers and their own money
Managers: ${P.managers.join(' and ')}. ${own}

## Past returns
These are past figures. They are not a promise. ${cmpLines(F)}${f.stars ? ` Star rating: ${f.stars} out of 5.` : ' Star rating: no rating yet.'}

## Largest fall so far
${fallTxt}

## Process record
${record ? `This fund publishes ${rb ? 'a rulebook' : 'no rulebook'}${rec.length ? ` and ${rec.length} monthly receipts` : ' and no monthly receipts'}.${rb && rb.annualNote ? ' Its rules are shared once a year in a note, not month by month.' : ''}` : 'This fund publishes no rulebook or monthly receipt, so its process cannot be checked here. The factsheet is its only published document.'}

## Investor return compared with fund return
${led}
${f.independentChecker ? `\n## Independent check\n${f.independentChecker.name}, ${f.independentChecker.date}: ${f.independentChecker.latestFinding}\n` : ''}`);
  if (!record) return docs;
  const now = rb.rules.map((r) => ({ ...r, ...Rules.versionAt(r, '2026-12-01') }));
  add('scheme-document', 'Scheme document', `
# Scheme document
## About the fund
${f.name} (illustrative) is a fictional fund used to demonstrate a method. It is a ${f.category} fund from ${f.house} that launched on ${f.launched}. It follows ${rb.rules.length} published rules. Nobody can invest in it.

## How the fund is run
The managers are ${P.managers.join(' and ')}. ${rec.length ? 'Each month, the Operations team writes a receipt that sets out, rule by rule, what the rule said, what the fund did, any gap and the reason for it. The receipt is signed by the fund manager and the compliance head.' : 'The fund follows its published rules.'}

## Fees and costs
The yearly fee is ${f.fees.yearlyFeePct}% of fund assets. Entry fee: ${f.fees.entryFee}. Exit fee: ${f.fees.exitFee}.

## Managers and their own money
${own}

## Independent check
${f.independentChecker ? `${f.independentChecker.name} checks the monthly receipts against the fund's records. Its latest finding (${f.independentChecker.date}): ${f.independentChecker.latestFinding}` : 'No independent check has been published for this fund yet.'}

## Risks
The value of the fund can fall as well as rise. ${fallTxt} Past returns are not a promise of future returns. The rules describe how the fund acts. They do not promise a result. A fund can follow all its rules and still lose money.

## Who should not use this fund
${f.whoShouldNotUse.map((x) => '- ' + x).join('\n')}

## How changes to the rules are published
Any change to a rule is written in the change log with the old range, the new range and the reason. Changes are published ${rb.publishDelayDays} days after they take effect.

## Contact
For questions about the documents: ${P.assistantContact}. The fund manager, ${P.leadManager}, is responsible for the documents.
`);
  add('rulebook', rb.annualNote ? 'Annual rule note' : 'Rulebook', `
# ${rb.annualNote ? 'Annual rule note' : 'Rulebook'}
## How to read this document
The fund follows ${rb.rules.length} rules. They are written as ranges, not exact formulas. ${rb.annualNote ? `This note is published once a year (${rb.published}) and has no monthly receipts.` : `Each month's receipt shows how the fund did against each rule. Rulebook as published on ${rb.published}.`}

${now.map((r) => `## ${r.id} ${r.title}\nRule: ${r.sentence} Allowed range: ${r.range}. Why this rule exists: ${r.why}`).join('\n\n')}
`);
  if (!rb.annualNote) add('change-log', 'Change log', `
# Change log
## How to read this log
Every edit to a rule is listed with its dates, the old range, the new range and the reason. Edits are published ${rb.publishDelayDays} days after they take effect. ${rb.changeLog.length ? '' : 'No rule has been changed since launch.'}

${rb.changeLog.map((c) => `## ${c.id} ${c.rule} changed on ${c.effective}\nRulebook change to rule ${c.rule}. Effective date: ${c.effective}. Published: ${c.published} (${rb.publishDelayDays} days later). Old range: ${c.old}. New range: ${c.new}. Reason: ${c.reason}`).join('\n\n')}
`);
  for (const r of rec) {
    const ml = monthLabel(r.month), c = { on: 0, near: 0, explained: 0, off: 0 }; r.rules.forEach((x) => c[x.status]++);
    const gaps = r.rules.filter((x) => x.reason);
    const sum = `In ${ml}, ${c.on} of ${r.rules.length} rules were on rule, ${c.near} near the edge and ${c.explained} off rule with an explanation.` +
      (gaps.length ? ' ' + gaps.map((g) => `${g.id} was off rule, explained. ${g.said} ${g.did} The gap was ${g.gapText}. Reason: ${g.reason}`).join(' ') : ` The fund followed all ${r.rules.length} rules.`) +
      (c.near ? ' ' + r.rules.filter((x) => x.status === 'near').map((x) => `${x.id} was near the edge of its range.`).join(' ') : '');
    add(`receipt-${r.month}`, `Receipt, ${ml}`, `
# Receipt, ${ml}
## Summary
${sum}

${r.rules.map((x) => `## ${x.id} ${x.title}\nWhat the rule said: ${x.said} What the fund did: ${x.did} Gap: ${x.gapText}. Status: ${STATUS[x.status]}.${x.reason ? ' Reason: ' + x.reason : ''}`).join('\n\n')}

## Fund return and sign-off
Fund return for ${ml}: ${sg(r.fundReturnPct)}. Benchmark: ${sg(r.benchmarkReturnPct)}. Category average: ${sg(r.categoryReturnPct)}. These are past figures, not a promise. Prepared by Operations. Signed by the fund manager, ${P.leadManager}, and the compliance head, ${P.complianceHead}. Issued ${r.issued}.
`);
  }
  if (F.id === 'meridian-rules') {
    const m = rec.find((x) => x.month === '2026-03'), r2 = m.rules.find((x) => x.id === 'R2'), a = rec.find((x) => x.month === '2026-04').rules.find((x) => x.id === 'R2');
    add('investor-letter', 'Investor letter after the fall', `
# Investor letter after the fall
## What happened
In March 2026 the fund fell ${fall.depthPct}% in one month. The benchmark fell ${f1(Math.abs(m.benchmarkReturnPct))}% in the same month. Only ${m.facts.breadth}% of tracked stocks stayed above their 200-day average.

## What the rules said
Rule R2 asked the fund to raise cash toward 10%. Rule R3, the cap on any single stock, did not change.

## What the fund did
${r2.did} The rule asked for about 10%. ${r2.reason} ${a.did.replace('Cash was', 'Cash reached')} by the end of April.

## Where things stand now
The fund was back to its pre-fall level by the end of ${monthLabel(fall.recoveredMonthEnd)}. This is a past figure and not a promise. The fall did not lead us to change any rule. Please read the March receipt for the full record.

## A reminder for investors
Investors who sold after the fall locked in the loss, and investors who added money before it felt it more. The investor-return ledger shows how the return investors earn can differ from the fund's return.
`);
  }
  return docs;
}
const SITE_GLOSSARY = [
  ['200-day average', 'The average price of a stock over the last 200 trading days. A stock above its 200-day average is in a rising trend. A stock below it is in a falling trend.'],
  ['Breadth', 'The share of tracked stocks that are above their 200-day average. Low breadth means most stocks are falling. A cash rule can use breadth.'],
  ['Equity exposure', 'The share of the fund held in shares.'],
  ['Cash', 'Money the fund holds that is not invested in shares or bonds. A rule can ask the fund to raise cash in weak markets.'],
  ['Turnover', 'How much of the fund is bought and sold in a year, as a share of the fund. A rule can set a range for it.'],
  ['Benchmark', 'A public index used as a yardstick for the fund.'],
  ['Category average', 'The average return of funds in the same category. The review trigger compares the fund with it.'],
  ['Time-weighted return', "The fund's own return. It chains each period's return and ignores when investors added or removed money. This is the number a factsheet shows."],
  ['Investor return', 'The return an investor actually earned, which depends on when they added or removed money. It is also called the money-weighted return or IRR.'],
  ['Largest fall', 'The biggest drop from a high point to a low point. It is also called a drawdown.'],
  ['Recovery', 'When the fund gets back to the level it had before a fall.'],
  ['Rulebook', "The fund's published rules, written as ranges. Changes are listed in the change log and published 30 days after they take effect."],
  ['Receipt', 'A monthly note that shows, for each rule, what the rule said, what the fund did, the gap and the reason. It is signed by the fund manager and the compliance head.'],
  ['Gap', 'The distance between what a rule said and what the fund did. A gap with a plain reason shows as "Off rule, explained".'],
  ['Yearly fee', 'The share of fund assets taken each year to run the fund. Also called the expense ratio.'],
  ['Independent check', "A review by a separate firm that compares the receipts with the fund's own trade and holding records."],
];
function siteDocs(rows) {
  const out = [];
  out.push({ id: 'glossary', title: 'Glossary', md: `# Glossary\n${SITE_GLOSSARY.map(([t, d]) => `## ${t}\n${d}`).join('\n\n')}\n` });
  out.push({ id: 'methods', title: 'How the Process Score works', md: `
# How the Process Score works
## What it measures
The Process Score runs from 0 to 100. It measures transparency and rule-following. It does not measure how well a fund has performed. It is not a rating, and it is never shown as stars. A fund can follow every one of its rules and still lose money. A fund with no published record scores 0 on process.

## How the points add up
Rulebook published as ranges with a dated change log: 20 points. Monthly receipts published, counted over the months since launch up to 12: 20 points. Share of published months on rule or explained: 20 points. Investor-return ledger published, from year two: 10 points. Managers' own money above the mandate, with full points at 15% or more of their liquid wealth: 10 points. Independent check in the last 12 months with the finding published: 10 points. Review trigger published and its status shown: 5 points. Fall note and documents complete: 5 points.

## What a receipt can and cannot tell you
A receipt shows what the fund's own rules said, what the fund did, the gap and the reason. It cannot tell you whether the rules are good ones, and it cannot tell you what will happen next. It does not recommend anything.
` });
  out.push({ id: 'funds', title: 'Funds on this platform', md: `# Funds on this platform\n${rows.map((r) => `## ${r.name}\n${r.name} (illustrative) is a ${r.category} fund from ${r.house}, launched ${r.launched}. Size: about Rs ${r.sizeCrore} crore. Yearly fee: ${r.expense}%. ${r.ret1y === null ? 'It is younger than a year, so it shows no 1-year return.' : `Past 1-year return: ${sg(r.ret1y)}.`} ${r.hasRecord ? `It publishes a process record: Process Score ${r.score} out of 100 and ${r.receiptCount} monthly receipts.${r.latestMonth ? ` Latest receipt (${monthLabel(r.latestMonth)}): ${STATUS[r.latestStatus]}.` : ''}` : 'It publishes no rulebook or monthly receipt, so its process cannot be checked here.'}`).join('\n\n')}\n` });
  return out;
}
module.exports = { buildDocs, siteDocs, SITE_GLOSSARY, STATUS };
