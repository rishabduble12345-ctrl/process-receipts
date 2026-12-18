/* Writes the assistant's corpus (/data/corpus/*.md) from the JSON in /data.
   You can also edit the .md files by hand. `npm run check-data` checks that the numbers still agree. */
const fs = require('fs'), path = require('path');
const Rules = require('../shared/rules');
const Ledger = require('../shared/ledger');
const D = path.join(__dirname, '..', 'data'), C = path.join(D, 'corpus');
const J = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const fund = J('fund.json'), rb = J('rulebook.json'), rec = J('receipts.json').receipts, ret = J('returns.json').months, led = J('ledger.json');
const { f1, monthLabel } = Rules;
const sign = (n) => (n >= 0 ? '+' : '-') + f1(Math.abs(n)) + '%';
const STATUS = { on: 'On rule', near: 'Near edge', explained: 'Off rule, explained', off: 'Off rule' };
const P = fund.people;
fs.mkdirSync(C, { recursive: true });
const write = (name, text) => fs.writeFileSync(path.join(C, name), text.trim() + '\n');
const now = rb.rules.map((r) => ({ ...r, ...Rules.versionAt(r, '2026-12-01') }));

const last = ret.length - 1, t12 = Rules.trailing(ret, last, 12);
const fall = fund.largestFall;
const WK = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' }, weeks = WK[fund.largestFall.weeks] || fund.largestFall.weeks;
const idxLow = ret.findIndex((r) => r.month === fall.lowMonthEnd);
let lvl = 1; let recovered = null; const peakLevel = 1;
for (let i = idxLow; i < ret.length; i++) { lvl *= i === idxLow ? 1 + ret[i].fund / 100 : 1 + ret[i].fund / 100; if (i > idxLow && lvl >= peakLevel && !recovered) recovered = ret[i].month; }

write('scheme-document.md', `
# Scheme document
## About the fund
${fund.name} is a fictional fund used to demonstrate a method. It is a ${fund.category} fund that launched on ${fund.launched}. It follows five published rules. Nobody can invest in it.

## How the fund is run
The managers are ${P.leadManager} (lead) and ${P.coManager}. The fund follows its rulebook. Each month, the Operations team writes a receipt that sets out, rule by rule, what the rule said, what the fund did, any gap and the reason. The fund manager and the compliance head, ${P.complianceHead}, sign it.

## Fees and costs
The yearly fee is ${fund.fees.yearlyFeePct}% of fund assets. Entry fee: ${fund.fees.entryFee}. Exit fee: ${fund.fees.exitFee}.

## Managers and their own money
${fund.managersOwnMoney.note} This is stated as a share of their liquid wealth, so it shows how much the managers have at stake.

## Independent check
${fund.independentChecker.name} checks the monthly receipts against the fund's records. Its latest finding (${fund.independentChecker.date}): ${fund.independentChecker.latestFinding}

## Risks
The value of the fund can fall as well as rise. The largest fall so far was ${fall.depthPct}% over ${weeks} weeks in March 2026. A larger fall is possible. Past returns are not a promise of future returns. The rules describe how the fund acts. They do not promise a result.

## Who should not use this fund
${fund.whoShouldNotUse.map((x) => '- ' + x).join('\n')}

## How changes to the rules are published
Any change to a rule is written in the change log with the old range, the new range and the reason. Changes are published ${rb.publishDelayDays} days after they take effect.

## Contact
For questions about the documents: ${P.assistantContact}. The fund manager, ${P.leadManager}, is responsible for the documents.
`);

write('factsheet.md', `
# Factsheet
## Key facts
Name: ${fund.name}. Category: ${fund.category}. Launched: ${fund.launched}. Fund size: about Rs ${fund.sizeCrore} crore as of ${fund.sizeAsOf}. Benchmark: ${fund.benchmark}.

## Fees
Yearly fee: ${fund.fees.yearlyFeePct}% of fund assets. Entry fee: ${fund.fees.entryFee}. Exit fee: ${fund.fees.exitFee}.

## Managers and their own money
Managers: ${P.leadManager} (lead) and ${P.coManager}. ${fund.managersOwnMoney.note}

## Past returns
These are past figures. They are not a promise. Over the 12 months to November 2026 the fund returned ${sign(t12.fundPct)} and the benchmark returned ${sign(t12.benchPct)}. The fund was ${f1(Math.abs(t12.gapPoints))} points ${t12.gapPoints >= 0 ? 'ahead of' : 'behind'} the benchmark.

## Largest fall so far
The largest fall so far was ${fall.depthPct}% over ${weeks} weeks, from the end of February 2026 to the end of March 2026. The fund was back to its pre-fall level by the end of ${monthLabel(recovered)}.

## Independent check
${fund.independentChecker.name}, ${fund.independentChecker.date}: ${fund.independentChecker.latestFinding}

## Investor return compared with fund return
Over the 12 months to November 2026 the fund returned ${sign(led.aggregate.fundReturnPct)}. The average investor return across ${led.aggregate.n} fictional investors was ${sign(led.aggregate.averageInvestorReturnPct)}, because investors added and removed money at different times. This is an illustration of method.
`);

write('rulebook.md', `
# Rulebook
## How to read the rulebook
The fund follows five rules. They are written as ranges, not exact formulas. Each month's receipt shows how the fund did against each rule. Rulebook as published on ${rb.published}.

${now.map((r) => `## ${r.id} ${r.title}\nRule: ${r.sentence} Allowed range: ${r.range}. Why this rule exists: ${r.why}`).join('\n\n')}
`);

write('change-log.md', `
# Change log
## How to read this log
Every edit to a rule in the rulebook is listed with its dates, the old range, the new range and the reason. Edits are published ${rb.publishDelayDays} days after they take effect.

${rb.changeLog.map((c) => `## ${c.id} ${c.rule} changed on ${c.effective}\nRulebook change to rule ${c.rule}. Effective date: ${c.effective}. Published: ${c.published} (${rb.publishDelayDays} days later). Old range: ${c.old}. New range: ${c.new}. Reason: ${c.reason}`).join('\n\n')}
`);

for (const r of rec) {
  const ml = monthLabel(r.month);
  const c = { on: 0, near: 0, explained: 0, off: 0 }; r.rules.forEach((x) => c[x.status]++);
  const gaps = r.rules.filter((x) => x.reason);
  const sum = `In ${ml}, ${c.on} of 5 rules were on rule, ${c.near} near the edge and ${c.explained} off rule with an explanation.` +
    (gaps.length ? ' ' + gaps.map((g) => `${g.id} was off rule, explained. ${g.said} ${g.did} The gap was ${g.gapText}. Reason: ${g.reason}`).join(' ') : ' The fund followed all five rules.') +
    (c.near ? ' ' + r.rules.filter((x) => x.status === 'near').map((x) => `${x.id} was near the edge of its range.`).join(' ') : '');
  write(`receipt-${r.month}.md`, `
# Receipt, ${ml}
## Summary
${sum}

${r.rules.map((x) => `## ${x.id} ${x.title}\nWhat the rule said: ${x.said} What the fund did: ${x.did} Gap: ${x.gapText}. Status: ${STATUS[x.status]}.${x.reason ? ' Reason: ' + x.reason : ''}`).join('\n\n')}

## Fund return and sign-off
Fund return for ${ml}: ${sign(r.fundReturnPct)}. Benchmark: ${sign(r.benchmarkReturnPct)}. These are past figures, not a promise. Prepared by Operations. Signed by the fund manager, ${P.leadManager}, and the compliance head, ${P.complianceHead}. Issued ${r.issued}.
`);
}

const r3 = rec.find((x) => x.month === '2026-03').rules.find((x) => x.id === 'R2');
write('investor-letter.md', `
# Investor letter after the fall
## What happened
In March 2026 the fund fell ${fall.depthPct}% over ${weeks} weeks. The benchmark fell ${f1(Math.abs(ret.find((r) => r.month === '2026-03').bench))}% in the same month. Only 31% of tracked stocks stayed above their 200-day average.

## What the rules said
Rule R2 asked the fund to raise cash toward 10%. Rule R3, the cap on any single stock, did not change.

## What the fund did
${r3.did} The rule asked for about 10%. ${r3.reason} Cash reached 9.2% by the end of April.

## Where things stand now
The fund was back to its pre-fall level by the end of ${monthLabel(recovered)}. This is a past figure and not a promise. The fall did not lead us to change any rule. Please read the March receipt for the full record.

## A reminder for investors
Investors who sold after the fall locked in the loss, and investors who added money before it felt it more. The investor-return ledger shows how the return investors earn can differ from the fund's return.
`);

const G = [
  ['200-day average', 'The average price of a stock over the last 200 trading days. A stock above its 200-day average is in a rising trend. A stock below it is in a falling trend.'],
  ['Breadth', 'The share of tracked stocks that are above their 200-day average. Low breadth means most stocks are falling. Rule R2 uses breadth.'],
  ['Equity exposure', 'The share of the fund held in shares. Rule R1 keeps it between 65% and 95%.'],
  ['Cash', 'Money the fund holds that is not invested in shares or bonds. Rule R2 raises cash toward 10% in weak markets.'],
  ['Turnover', 'How much of the fund is bought and sold in a year, as a share of the fund. Rule R4 sets a range. Here it is the last three months of trading, scaled to a year.'],
  ['Benchmark', 'A public index used as a yardstick for the fund. Ours is the fictional Meridian Broad Market Index.'],
  ['Time-weighted return', 'The fund\'s own return. It chains each period\'s return and ignores when investors added or removed money. This is the number a factsheet shows.'],
  ['Investor return', 'The return an investor actually earned, which depends on when they added or removed money. It is also called the money-weighted return or IRR.'],
  ['Largest fall', 'The biggest drop from a high point to a low point. Ours is 9.3% over four weeks in March 2026. It is also called a drawdown.'],
  ['Recovery', 'When the fund gets back to the level it had before a fall.'],
  ['Rulebook', 'The fund\'s five published rules, written as ranges. Changes are listed in the change log and published 30 days after they take effect.'],
  ['Receipt', 'A monthly note that shows, for each rule, what the rule said, what the fund did, the gap and the reason. It is signed by the fund manager and the compliance head.'],
  ['Gap', 'The distance between what a rule said and what the fund did. A gap with a plain reason shows as "Off rule, explained".'],
  ['Yearly fee', 'The share of fund assets taken each year to run the fund. Also called the expense ratio. Ours is 1.05%.'],
  ['Independent check', 'A review by a separate firm that compares the receipts with the fund\'s own trade and holding records.'],
];
write('glossary.md', `# Glossary\n${G.map(([t, d]) => `## ${t}\n${d}`).join('\n\n')}`);
console.log('corpus written:', fs.readdirSync(C).length, 'files; recovered', recovered);
