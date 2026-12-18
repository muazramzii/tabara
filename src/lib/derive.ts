// The money maths, as a pure function.
//
// Extracted from finance-context so it can be tested without mounting a React
// provider. This is the calculation that decides every number on the home
// screen, so it should be verifiable directly rather than only through the UI.
//
// Two different questions, kept apart:
//   balance  what you actually have: every transaction ever, carried forward.
//   budget   what this month may spend: the profile's salary is the plan,
//            and it never counts toward the balance until it is recorded.

import { ADJUSTMENT_CATEGORY_ID } from "../constants/categories";
import type { Transaction, UserProfile } from "./db";
import { isThisMonth } from "./format";

export type Mood = { emoji: string; title: string; subtitle: string };

export type Derived = {
  /** Real spending this month — savings transfers excluded. */
  spent: number;
  /** Money moved into savings this month. */
  saved: number;
  /** Money moved into savings over all time. */
  savedTotal: number;
  /** Income transactions logged this month. */
  earned: number;
  /** This month's planning income: salary (planned or logged) plus other income. */
  income: number;
  /** Money in hand: all income minus all spending and savings, ever. */
  balance: number;
  /** Income minus the savings goal — what there is to spend. */
  budget: number;
  remaining: number;
  savingsGoal: number;
  /** A salary is set in the profile but none is recorded for this month. */
  salaryPending: boolean;
  mood: Mood;
};

/** True for the entry that corrects the balance. It is not income or spending. */
export const isAdjustment = (t: Pick<Transaction, "category">) =>
  t.category === ADJUSTMENT_CATEGORY_ID;

// All sums run on whole sen, so long histories cannot drift by fractions.
const toSen = (rm: number) => Math.round(rm * 100);
const sumSen = (txns: Transaction[]) => txns.reduce((s, t) => s + toSen(t.amount), 0);

export function computeMood(spent: number, budget: number): Mood {
  if (budget <= 0)
    return { emoji: "🦫", title: "Kapy is waiting", subtitle: "Set your income to start tracking" };
  const ratio = spent / budget;
  if (ratio <= 0.7)
    return { emoji: "🦫", title: "Kapy is feeling chill", subtitle: "You're well within budget" };
  if (ratio <= 1)
    return { emoji: "🦫", title: "Kapy is a bit careful", subtitle: "Getting close to your budget" };
  return { emoji: "🦫", title: "Kapy is stressed", subtitle: "You've gone over budget this month" };
}

export function deriveTotals(
  transactions: Transaction[],
  profile: UserProfile | null
): Derived {
  const salaryPlan = profile?.income ?? 0;
  const savingsGoal = profile?.savingsGoal ?? 0;

  const balanceSen =
    sumSen(transactions.filter((t) => t.type === "income")) -
    sumSen(transactions.filter((t) => t.type === "expense"));

  const real = transactions.filter((t) => !isAdjustment(t));
  const thisMonth = real.filter((t) => isThisMonth(t.date));

  // Moving money into savings is stored as an expense in the "savings"
  // category. It leaves your spendable pool, but it is not *spending* — so
  // it's tracked separately and no longer counts against the budget or
  // makes Kapy stressed.
  const isSavings = (t: Transaction) => t.type === "expense" && t.category === "savings";

  const incomes = thisMonth.filter((t) => t.type === "income");
  const salarySen = sumSen(incomes.filter((t) => t.category === "salary"));
  const earnedSen = sumSen(incomes);

  // A recorded salary replaces the planned one rather than adding to it, so
  // the same pay is never counted twice.
  const income = (Math.max(toSen(salaryPlan), salarySen) + earnedSen - salarySen) / 100;

  const saved = sumSen(thisMonth.filter(isSavings)) / 100;
  const spent = sumSen(thisMonth.filter((t) => t.type === "expense" && !isSavings(t))) / 100;
  const budget = Math.max(income - savingsGoal, 0);

  return {
    spent,
    saved,
    savedTotal: sumSen(real.filter(isSavings)) / 100,
    earned: earnedSen / 100,
    income,
    balance: balanceSen / 100,
    budget,
    remaining: budget - spent,
    savingsGoal,
    salaryPending: salaryPlan > 0 && salarySen === 0,
    mood: computeMood(spent, budget),
  };
}

/**
 * The 50/30/20 targets. A savings goal takes its own share first and needs and
 * wants split what is left 5:3, so the three never add up to more than income.
 * With a goal of exactly 20% this is plain 50/30/20.
 */
export function budgetSplit(income: number, savingsGoal: number) {
  const total = Math.max(income, 0);
  const savings = savingsGoal > 0 ? Math.min(savingsGoal, total) : total * 0.2;
  const rest = total - savings;
  const needs = (rest * 5) / 8;
  const wants = rest - needs;
  const needsPct = total > 0 ? Math.round((needs / total) * 100) : 50;
  const savingsPct = total > 0 ? Math.round((savings / total) * 100) : 20;
  return { needs, wants, savings, needsPct, savingsPct, wantsPct: 100 - needsPct - savingsPct };
}

/** The signed correction that makes the balance equal what the person says they have. */
export const adjustmentFor = (balance: number, actual: number) =>
  (toSen(actual) - toSen(balance)) / 100;
