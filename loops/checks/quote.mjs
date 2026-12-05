// The quote is recomputed for consistency: fee and payment split from the marketplace rules, per-sample
// prices from the totals, totals that grow and per-sample prices that do not as the order grows, the budget flag,
// and a one-sample price near the planner's own estimate plus the fee.
import { readJSON, fail, pass, isNum, near } from './lib.mjs';

const q = readJSON('out/quote.json');
const b = readJSON('booking.json');
const budget = b.spec && b.spec.budget_usd;
const est = b.option && b.option.cost && b.option.cost.estimate_usd;
const P = [];

if (q.currency !== 'USD') P.push('currency must be "USD"');
if (q.fee !== 0.12) P.push(`fee must be 0.12, the marketplace fee in planner/MARKET.md, not ${q.fee}`);
const pay = q.payments;
if (!Array.isArray(pay) || pay.length !== 3 || !near(pay[0], 0.2, 1e-9) || !near(pay[1], 0.6, 1e-9) || !near(pay[2], 0.2, 1e-9)) P.push('payments must be [0.2, 0.6, 0.2]: at booking, at handover and at delivery');

const rows = Array.isArray(q.rows) ? q.rows : [];
if (rows.length < 4) P.push(`rows has ${rows.length} order sizes; give at least 4, such as 1, 2, 5 and 10 samples`);
const parsed = [];
rows.forEach((r, i) => {
  const n = parseFloat((String(r.size || '').match(/\d+(\.\d+)?/) || [])[0]);
  if (!isNum(n) || n <= 0) P.push(`rows[${i}].size "${r.size}" must start with its number of samples`);
  for (const k of ['total', 'per_sample', 'low', 'high']) if (!isNum(r[k]) || r[k] < 0) P.push(`rows[${i}].${k} must be a non-negative number`);
  if (isNum(r.low) && isNum(r.total) && isNum(r.high) && !(r.low <= r.total && r.total <= r.high)) P.push(`rows[${i}]: low ${r.low} <= total ${r.total} <= high ${r.high} does not hold`);
  if (isNum(n) && isNum(r.total) && isNum(r.per_sample) && !near(r.per_sample, r.total / n, Math.max(1, (r.total / n) * 0.01))) P.push(`rows[${i}].per_sample is ${r.per_sample} but total / ${n} is ${Math.round(r.total / n)}`);
  if (isNum(n) && n > 0) parsed.push({ ...r, n });
});
parsed.sort((x, y) => x.n - y.n);
for (let i = 1; i < parsed.length; i++) {
  const [x, y] = [parsed[i - 1], parsed[i]];
  if (isNum(x.total) && isNum(y.total) && y.total < x.total) P.push(`the total falls from ${x.total} for ${x.n} to ${y.total} for ${y.n}; a bigger order never costs less in total`);
  if (isNum(x.per_sample) && isNum(y.per_sample) && y.per_sample > x.per_sample * 1.001) P.push(`the price per sample rises from ${x.per_sample} for ${x.n} to ${y.per_sample} for ${y.n}`);
}
const one = parsed[0];
if (typeof q.over_budget !== 'boolean') P.push('over_budget must be true or false');
else if (isNum(budget) && one && isNum(one.total) && q.over_budget !== one.total > budget) P.push(`over_budget is ${q.over_budget} but the ${one.n}-sample total of ${one.total} against the budget of ${budget} says ${one.total > budget}`);
if (isNum(est) && one && one.n === 1 && isNum(one.total) && (one.total < est * 0.8 || one.total > est * 1.12 * 1.5)) P.push(`the 1-sample total of ${one.total} is far from the planner's estimate of ${est} plus the 12 % fee (${Math.round(est * 1.12)}); fix it or explain the difference in assumptions`);
if (!Array.isArray(q.basis) || !q.basis.length) P.push('basis must cite where the prices come from');
if (!Array.isArray(q.assumptions) || !q.assumptions.length) P.push('assumptions must list the batch discounts as policy and anything else assumed');
if (!JSON.stringify(q).toLowerCase().includes('estimate')) P.push('label the quote as an estimate in basis or assumptions');
if (P.length) fail(P);
pass(`${parsed.length} order sizes, 1 sample ${one ? one.total : '?'} USD, over budget: ${q.over_budget}`);
