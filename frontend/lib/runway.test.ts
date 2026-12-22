import { describe, expect, it } from "vitest";
import shared from "../../shared/runway-cases.json";
import { computeRunway, expandRepeatingEvents, type RepeatingEvent } from "./runway";

type SharedEvent = { amount: number; frequency: string; first_date?: string; day_of_month?: number };

const repeating = (e: SharedEvent): RepeatingEvent => ({
  amount: e.amount,
  frequency: e.frequency as RepeatingEvent["frequency"],
  firstDate: e.first_date,
  dayOfMonth: e.day_of_month,
});

describe("shared cases (also run against the Python version)", () => {
  it.each(shared.runway)("$name", ({ input, expected }) => {
    const expand = (events: SharedEvent[]) =>
      expandRepeatingEvents(events.map(repeating), input.start_date, input.end_date);
    const result = computeRunway({
      startDate: input.start_date,
      endDate: input.end_date,
      moneyNow: input.money_now,
      incomeEvents: [...input.income, ...expand(input.repeating_income)],
      bills: [...input.bills, ...expand(input.repeating_bills)],
      weeklySpending: input.weekly_spending,
      buffer: input.buffer,
    });
    expect(result).toEqual({
      runOutDate: expected.run_out_date,
      surplus: expected.surplus,
      endingBalance: expected.ending_balance,
      lowestBalance: expected.lowest_balance,
      lowestBalanceDate: expected.lowest_balance_date,
      safeToSpendPerWeek: expected.safe_to_spend_per_week,
    });
  });

  it.each(shared.expand)("$name", ({ event, start_date, end_date, dates }) => {
    const expanded = expandRepeatingEvents([repeating(event)], start_date, end_date);
    expect(expanded.map((e) => e.date)).toEqual(dates);
  });
});

describe("invalid input", () => {
  const base = {
    startDate: "2027-01-11", endDate: "2027-02-07", moneyNow: 1, incomeEvents: [], bills: [], weeklySpending: 1,
  };
  it.each([
    { endDate: "2027-01-10" },
    { weeklySpending: -1 },
    { buffer: -1 },
    { moneyNow: NaN },
    { bills: [{ date: "2027-01-12", amount: -5 }] },
  ])("rejects %o", (bad) => {
    expect(() => computeRunway({ ...base, ...bad })).toThrow();
  });
  it("rejects repeating events with missing details", () => {
    expect(() => expandRepeatingEvents([{ amount: 1, frequency: "weekly" }], "2027-01-01", "2027-02-01")).toThrow();
    expect(() => expandRepeatingEvents([{ amount: 1, frequency: "monthly" }], "2027-01-01", "2027-02-01")).toThrow();
  });
});
