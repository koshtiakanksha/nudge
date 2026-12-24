/** One total for each category, for a whole month. January 6, 2027 is a Wednesday, and setup was on January 4. */
import { describe, expect, it } from "vitest";
import { bankMoney, deleteMonth, deletePastMonth, logPurchase, savePastMonth } from "./actions";
import { budgets } from "./budgets";
import { bought, stateWith, WED } from "./fixtures";
import { beforeSetup, monthSpending } from "./history";
import { investing } from "./invest";
import { exportBackup, importBackup, type NudgeState } from "./state";

const INVEST = { id: "inv", name: "Index fund", amount: 0, per: "month" as const, type: "investing" as const };
const FEB = "2027-02-10";
const state = (changes: Parameters<typeof stateWith>[0] = {}): NudgeState => stateWith({ bills: [INVEST], budget: null, investGoals: [], ...changes });
const FIRST = { month: "2027-02", totals: { groc: 200, inv: 100 }, income: { pay: 800 }, inBank: true };

describe("the bank balance", () => {
  it("moves by what the totals come to, and by the difference when they change", () => {
    const saved = savePastMonth(state(), FIRST, FEB);
    expect(bankMoney(saved)).toBe(3500);
    expect(bankMoney(savePastMonth(saved, { ...FIRST, totals: { groc: 250.5 } }, FEB))).toBe(3549.5);
    expect(bankMoney(savePastMonth(saved, { ...FIRST, inBank: false }, FEB))).toBe(3000);
    expect(bankMoney(deletePastMonth(saved, "2027-02", FEB))).toBe(3000);
  });
  it("is the starting balance and every entry since, with a month that has both", () => {
    const entry = logPurchase(savePastMonth(state(), FIRST, FEB), { text: "tacos", amount: 9.5, date: FEB }, "eat", FEB);
    expect(bankMoney(entry)).toBe(3490.5);
    expect(monthSpending(entry, "2027-02")).toMatchObject({ earned: 800, spent: 209.5, invested: 100, saved: 490.5 });
    expect(deleteMonth(entry, "2027-02", FEB)).toMatchObject({ balance: 3000, log: [], history: [] });
  });
  it("stays when it had the month already", () => {
    expect(bankMoney(savePastMonth(state(), { ...FIRST, month: "2026-11", inBank: false }, WED))).toBe(3000);
    expect(["2026-12", "2027-01", "2027-02"].map((month) => beforeSetup(state(), month))).toEqual(["yes", "partly", "no"]);
    expect(beforeSetup(state({ startedOn: "2027-01-01" }), "2027-01")).toBe("no");
  });
  it("survives a backup", () => {
    const saved = savePastMonth(state(), FIRST, FEB);
    expect(importBackup(exportBackup(saved, FEB).text)).toMatchObject({ state: { balance: 3500, history: [FIRST] } });
  });
});

it("counts for the invest goal", () => {
  const saved = savePastMonth(state({ investGoals: [{ from: "2027-02", amount: 150 }] }), FIRST, FEB);
  expect(investing(saved, "2027-02")).toMatchObject({ invested: 100, left: 50 });
});

it("counts for monthly limits. A weekly one can't know which week it was", () => {
  const saved = savePastMonth(state({ log: [bought(FEB, "socks", 5, "shop")] }), { month: "2027-02", totals: { groc: 200, shop: 30 }, inBank: true }, FEB);
  const found = budgets(saved, FEB)!;
  expect(found.rows.find((r) => r.id === "shop")!.amount).toBe("$35 of $60 / month");
  expect(found.rows.find((r) => r.id === "groc")!.amount).toBe("$0 of $60 / week");
  expect(found).toMatchObject({ used: 235, typedWeekly: true });
});
