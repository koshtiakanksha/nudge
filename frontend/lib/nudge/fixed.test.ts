/** Fixed or flexible, without asking. January 6, 2027 is a Wednesday, and setup was that Monday. */
import { describe, expect, it } from "vitest";
import { setFixed } from "./actions";
import { fixedCategories, fixedTest, fixedToCome, isFixed } from "./fixed";
import { bought, spending, stateWith, WED } from "./fixtures";
import { makeBill } from "./schedule";
import type { Category, NudgeState } from "./state";

const named = (name: string, changes: Partial<Category> = {}): Category => ({ id: name.toLowerCase(), name, amount: 0, per: "month", type: "spending", ...changes });
const state = (changes: Parameters<typeof stateWith>[0] = {}): NudgeState => stateWith({ bills: [], incomes: [], budget: null, investGoals: [], end: "2027-03-16", ...changes });
const fixed = (s: NudgeState, today = WED) => fixedCategories(s, today).map((c) => c.name);

describe("a category is fixed", () => {
  it("by its name", () => {
    const yes = ["Rent", "Electricity", "Electric", "Utilities", "Phone", "Phone bill", "Internet", "Wi-Fi", "Car insurance", "Tuition", "Student loans", "Subscriptions", "Mortgage", "Water bill"];
    const no = ["Groceries", "Gas", "Eating out", "Fun", "Headphones", "Parents", "Transport", "Health", "Trends"];
    expect(fixed(state({ bills: [...yes, ...no].map((n) => named(n)) }))).toEqual(yes);
  });
  it("if it has a repeat, but Other never is", () => {
    const box = { ...makeBill("b", "Gym pass", 15, "month", "2027-02-03"), into: "fun" };
    expect(fixed(state({ bills: [box] }))).toEqual(["Fun"]);
    expect(fixed(state({ bills: [{ ...box, into: "other" }] }))).toEqual([]);
    expect(fixed(state({ bills: [{ ...box, per: "once" }] }))).toEqual([]);
  });
  it("if it costs about the same around the same day each month", () => {
    const club = (...days: [string, number][]) => fixed(state({ log: days.map(([date, amount]) => bought(date, "club", amount, "fun")) }));
    expect(club(["2026-11-03", 40], ["2026-12-04", 42], ["2027-01-03", 41])).toEqual(["Fun"]);
    expect(club(["2026-12-04", 40], ["2027-01-03", 40])).toEqual(["Fun"]);
    expect(club(["2027-01-03", 40])).toEqual([]); // once isn't a pattern
    expect(club(["2026-12-04", 40], ["2027-01-03", 60])).toEqual([]);
    expect(club(["2026-12-18", 40], ["2027-01-03", 40])).toEqual([]);
    expect(club(["2026-10-04", 40], ["2026-11-03", 40])).toEqual([]); // stopped
  });
  it("but not because two of many purchases happen to match", () => {
    expect(fixed(state({ log: spending(20) }))).toEqual([]);
    expect(fixed(state({ log: [...spending(12, "groc").slice(0, 27), bought("2026-12-04", "costco", 60, "groc"), bought("2027-01-03", "costco", 60, "groc")] }))).toEqual([]);
  });
  it("never when it's savings or investments", () => {
    expect(isFixed(state(), named("Loan fund", { type: "saving" }), WED)).toBe(false);
  });
});

it("knows a fixed purchase in a flexible category by its own name", () => {
  const isFixedItem = fixedTest(state({ bills: [named("Phone", { fixed: false })] }), WED);
  const about = (text: string, category = "other") => isFixedItem({ text, category });
  expect(["rent", "phone bill", "Electric bill", "car insurance", "phone"].map((t) => about(t))).toEqual(Array(5).fill(true));
  expect(["phone case", "tacos", "gas", "rental car", "internet cafe"].map((t) => about(t))).toEqual(Array(5).fill(false));
  expect(about("phone bill", "phone")).toBe(false); // the user said that one is flexible
});

it("can be overridden, and choosing the same as Nudge goes back to automatic", () => {
  const s = state({ bills: [named("Phone")] });
  const flexible = setFixed(s, "phone", false, WED);
  expect(fixed(flexible)).toEqual([]);
  expect(setFixed(flexible, "phone", true, WED)).toEqual(s);
  expect(fixed(setFixed(s, "groc", true, WED))).toEqual(["Phone", "Groceries"]);
});

describe("fixed costs to come", () => {
  const RENT = named("Rent");
  const come = (changes: Parameters<typeof stateWith>[0], today = WED) => fixedToCome(state({ bills: [RENT], ...changes }), today).map((e) => [e.date, e.amount, e.name]);
  it("are a month after each one typed in", () => {
    expect(come({ log: [bought("2026-12-02", "rent", 600, "rent"), bought("2027-01-02", "rent", 620, "rent")] })).toEqual([["2027-02-02", -620, "Rent"], ["2027-03-02", -620, "Rent"]]);
    expect(come({ log: [bought("2026-12-31", "rent", 600, "rent")] }).map(([date]) => date)).toEqual(["2027-01-31", "2027-02-28"]);
    expect(come({ log: [bought("2027-01-05", "phone bill", 45, "other")] })[0]).toEqual(["2027-02-05", -45, "Other"]);
  });
  it("are still to come when they're a few days late, unless that was before setup", () => {
    const log = [bought("2026-12-02", "rent", 600, "rent")];
    expect(come({ log, startedOn: "2026-11-20" }).map(([date]) => date)).toEqual(["2027-01-07", "2027-02-02", "2027-03-02"]);
    expect(come({ log }).map(([date]) => date)).toEqual(["2027-02-02", "2027-03-02"]);
  });
  it("don't count what already adds itself", () => {
    const repeat = { ...makeBill("r", "Rent", 600, "month", "2027-02-01"), into: "rent" };
    expect(come({ bills: [RENT, repeat], log: [bought("2027-01-02", "january", 600, "rent"), bought("2027-01-02", "Rent", 550, "other")] })).toEqual([]);
  });
  it("use the limit until something is typed in", () => {
    expect(come({ bills: [named("Rent", { amount: 700 })] })).toEqual([["2027-02-01", -700, "Rent"], ["2027-03-01", -700, "Rent"]]);
  });
  it("don't expect a term's tuition again next month", () => {
    expect(come({ bills: [named("Tuition")], log: [bought("2027-01-05", "spring", 4000, "tuition")] })).toEqual([]);
    expect(come({ bills: [named("Tuition")], log: [bought("2026-12-05", "plan", 400, "tuition"), bought("2027-01-05", "plan", 400, "tuition")] })).toHaveLength(2);
  });
  it("go by the week when there are many small ones", () => {
    const week = come({ bills: [named("Utilities")], log: spending(2, "utilities", "laundry") });
    expect(week.slice(0, 2)).toEqual([["2027-01-13", -14, "Utilities"], ["2027-01-20", -14, "Utilities"]]);
  });
});
