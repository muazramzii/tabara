// The month's money maths. This is the calculation behind every number on the
// home screen, and it was wrong once in a way nobody noticed for a while:
// income and savings transfers were ignored, so logging a salary changed
// nothing and only spending moved the balance. These lock that behaviour down.

import test from "node:test";
import assert from "node:assert/strict";
import { adjustmentFor, budgetSplit, deriveTotals } from "../src/lib/derive";
import type { Transaction } from "../src/lib/db";

let seq = 0;
const txn = (
  amount: number,
  type: "expense" | "income",
  category: string,
  date = new Date()
): Transaction => ({ id: String(++seq), amount, type, category, date });

const lastMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  // Guard against the 31st landing in a short month and skipping back two.
  d.setDate(1);
  return d;
};

const profile = (income: number, savingsGoal = 0) => ({ income, savingsGoal });

test("empty account produces zeros, not NaN", () => {
  const d = deriveTotals([], null);
  for (const [key, value] of Object.entries(d)) {
    if (typeof value === "number") {
      assert.ok(Number.isFinite(value), `${key} should be finite, got ${value}`);
    }
  }
  assert.equal(d.balance, 0);
  assert.equal(d.income, 0);
});

test("income adds to the balance", () => {
  const d = deriveTotals([txn(500, "income", "freelance")], profile(1000));
  assert.equal(d.earned, 500);
  assert.equal(d.income, 1500, "planned salary plus other income, for the budget");
  assert.equal(d.balance, 500, "the planned salary is not money in hand until recorded");
});

test("spending deducts from the balance", () => {
  const d = deriveTotals(
    [txn(1000, "income", "salary"), txn(200, "expense", "food")],
    profile(1000)
  );
  assert.equal(d.spent, 200);
  assert.equal(d.balance, 800);
});

test("savings leaves the balance but is not spending", () => {
  const d = deriveTotals(
    [txn(1000, "income", "salary"), txn(300, "expense", "savings")],
    profile(1000)
  );
  assert.equal(d.saved, 300);
  assert.equal(d.spent, 0, "a savings transfer is not spending");
  assert.equal(d.balance, 700, "but it does leave the spendable pool");
});

test("the balance carries over from earlier months", () => {
  const d = deriveTotals(
    [
      txn(1000, "income", "salary", lastMonth()),
      txn(300, "expense", "food", lastMonth()),
      txn(200, "expense", "savings", lastMonth()),
      txn(50, "expense", "food"),
    ],
    profile(1000)
  );
  assert.equal(d.balance, 450);
  assert.equal(d.spent, 50, "but spending is this month only");
  assert.equal(d.saved, 0);
  assert.equal(d.savedTotal, 200, "savings are kept across months too");
});

test("a recorded salary replaces the planned one instead of adding to it", () => {
  const same = deriveTotals([txn(1700, "income", "salary")], profile(1700));
  assert.equal(same.income, 1700);
  assert.equal(same.salaryPending, false);

  const short = deriveTotals([txn(100, "income", "salary")], profile(1700));
  assert.equal(short.income, 1700, "a part payment does not add on top of the plan");

  const more = deriveTotals([txn(1900, "income", "salary")], profile(1700));
  assert.equal(more.income, 1900);
});

test("salary is pending only while none is recorded this month", () => {
  assert.equal(deriveTotals([], profile(1700)).salaryPending, true);
  assert.equal(
    deriveTotals([txn(1700, "income", "salary", lastMonth())], profile(1700)).salaryPending,
    true
  );
  assert.equal(deriveTotals([], profile(0)).salaryPending, false, "no salary to expect");
});

test("a balance adjustment moves the balance and nothing else", () => {
  const before = [txn(100, "expense", "food")];
  const up = deriveTotals(
    [...before, txn(600, "income", "balance_adjustment")],
    profile(1000)
  );
  assert.equal(up.balance, 500);
  assert.equal(up.earned, 0, "a correction is not income");
  assert.equal(up.income, 1000);
  assert.equal(up.spent, 100);

  const down = deriveTotals(
    [...before, txn(40, "expense", "balance_adjustment")],
    profile(1000)
  );
  assert.equal(down.balance, -140);
  assert.equal(down.spent, 100, "a downward correction is not spending");
});

test("adjustmentFor gives the correction that reaches the real balance", () => {
  assert.equal(adjustmentFor(-1292.65, 500), 1792.65);
  assert.equal(adjustmentFor(100.3, 100.1), -0.2);
  assert.equal(adjustmentFor(250, 250), 0);
});

test("the 50/30/20 targets never add up to more than income", () => {
  const plain = budgetSplit(1700, 0);
  assert.deepEqual([plain.needs, plain.wants, plain.savings], [850, 510, 340]);
  assert.deepEqual([plain.needsPct, plain.wantsPct, plain.savingsPct], [50, 30, 20]);

  const bigGoal = budgetSplit(1700, 400);
  assert.deepEqual([bigGoal.needs, bigGoal.wants, bigGoal.savings], [812.5, 487.5, 400]);
  assert.equal(bigGoal.needsPct + bigGoal.wantsPct + bigGoal.savingsPct, 100);

  const all = budgetSplit(100, 500);
  assert.deepEqual([all.needs, all.wants, all.savings], [0, 0, 100]);
});

test("savings does not count against the budget", () => {
  const withSavings = deriveTotals([txn(300, "expense", "savings")], profile(1000));
  const withNothing = deriveTotals([], profile(1000));
  assert.equal(
    withSavings.remaining,
    withNothing.remaining,
    "moving money to savings must not eat the spending budget"
  );
});

test("only this month counts", () => {
  const d = deriveTotals(
    [txn(999, "expense", "food", lastMonth()), txn(50, "expense", "food")],
    profile(1000)
  );
  assert.equal(d.spent, 50, "last month's spending must not leak in");
});

test("budget is income minus the savings goal", () => {
  const d = deriveTotals([], profile(1000, 200));
  assert.equal(d.budget, 800);
  assert.equal(d.remaining, 800);
});

test("budget never goes negative when the goal exceeds income", () => {
  const d = deriveTotals([], profile(500, 900));
  assert.equal(d.budget, 0, "clamped, so percentages don't invert");
});

test("mood tracks how much of the budget is spent", () => {
  assert.match(deriveTotals([], null).mood.title, /waiting/, "no income set");
  assert.match(
    deriveTotals([txn(100, "expense", "food")], profile(1000)).mood.title,
    /chill/
  );
  assert.match(
    deriveTotals([txn(900, "expense", "food")], profile(1000)).mood.title,
    /careful/
  );
  assert.match(
    deriveTotals([txn(1500, "expense", "food")], profile(1000)).mood.title,
    /stressed/
  );
});

test("overspending gives negative remaining, not a clamped zero", () => {
  const d = deriveTotals([txn(1200, "expense", "food")], profile(1000));
  assert.equal(d.remaining, -200, "the screen needs to show how far over");
});

test("decimal amounts stay accurate to the sen", () => {
  const d = deriveTotals(
    [txn(10.1, "expense", "food"), txn(20.2, "expense", "food")],
    profile(100)
  );
  assert.ok(Math.abs(d.spent - 30.3) < 0.000001, `got ${d.spent}`);
});

test("the balance does not depend on the profile having loaded", () => {
  // It used to: a profile still in flight read as income zero and Home showed
  // minus everything ever spent. The balance is now the transactions alone.
  const txns: Transaction[] = [
    txn(1800, "income", "salary"),
    txn(645.1, "expense", "food"),
    txn(400, "expense", "savings"),
  ];
  assert.equal(deriveTotals(txns, profile(1800, 400)).balance, 754.9);
  assert.equal(deriveTotals(txns, null).balance, 754.9);
});
