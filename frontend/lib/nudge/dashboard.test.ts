/** The Insights dashboard. January 6, 2027 is a Wednesday. */
import { describe, expect, it } from "vitest";
import { bigDay, cards, compare, heat, outlook, slices, topPlaces, totalsOf, yearInvesting } from "./dashboard";
import { bought, stateWith, WED } from "./fixtures";
import { yearNotes } from "./month-view";
import { makeBill } from "./schedule";
import type { NudgeState } from "./state";

const INVEST = { id: "inv", name: "Index fund", amount: 0, per: "month" as const, type: "investing" as const };
const state = (changes: Parameters<typeof stateWith>[0] = {}): NudgeState => stateWith({ bills: [INVEST], budget: null, investGoals: [], ...changes });
const pay = (date: string, amount: number) => ({ ...bought(date, "Pay", -amount, "other", "income"), source: "pay" });
const put = (date: string, amount: number) => bought(date, "vanguard", amount, "inv", "saving");
const cardsOf = (s: NudgeState, period: string, today = WED) => cards(s, period, today, compare(s, period, today));

describe("comparing", () => {
  const log = [bought("2026-12-03", "a", 30), bought("2026-12-20", "b", 500), bought("2027-01-05", "c", 45)];
  it("uses the same days while a month is still going, and all of it afterwards", () => {
    expect(compare(state({ log }), "2027-01", WED)).toMatchObject({ now: { spent: 45 }, before: { spent: 30 }, when: "by Dec 6" });
    expect(compare(state({ log }), "2027-01", "2027-02-02")).toMatchObject({ before: { spent: 530 }, when: "in December" });
  });
  it("fits a longer month into a shorter one", () => {
    const s = state({ log: [bought("2027-02-28", "a", 9), bought("2027-03-01", "b", 1)] });
    expect(compare(s, "2027-03", "2027-03-31")).toMatchObject({ before: { spent: 9 }, when: "by Feb 28" });
  });
  it("doesn't set part of a month against typed totals for a whole one", () => {
    const s = state({ log: [bought(WED, "c", 45)], history: [{ month: "2026-12", totals: { groc: 300 } }] });
    expect(compare(s, "2027-01", WED)).toBeNull();
    expect(compare(s, "2027-01", "2027-02-01")).toMatchObject({ before: { spent: 300 } });
    const typedNow = state({ log: [bought("2026-12-02", "a", 30)], history: [{ month: "2027-01", totals: { groc: 300 } }] });
    expect(compare(typedNow, "2027-01", WED)).toBeNull();
  });
  it("only sets a year against months that both years have", () => {
    const history = ["2025-03", "2026-03", "2026-04"].map((month, i) => ({ month, totals: { groc: 100 * (i + 1) } }));
    expect(compare(state({ history }), "2026", WED)).toMatchObject({ now: { spent: 200, months: 1 }, before: { spent: 100 }, when: "in the same months of 2025" });
    expect(compare(state({ history }), "2025", WED)).toBeNull();
  });
});

const card = (s: NudgeState, name: string, period: string, today = WED) => cardsOf(s, period, today).find((c) => c.name === name);

describe("the cards", () => {
  const log = [pay("2026-12-01", 1000), bought("2026-12-02", "a", 400), pay("2027-01-02", 1000), bought("2027-01-03", "b", 300), put("2027-01-04", 100)];
  it("say what's left over and how that changed", () => {
    expect(card(state({ log }), "Left over", "2027-01")).toEqual({ name: "Left over", value: "$600", note: "About the same as by Dec 6" });
    expect(card(state({ log: [...log, bought(WED, "c", 50)] }), "Left over", "2027-01")).toEqual({ name: "Left over", value: "$550", note: "$50 less than by Dec 6", tone: "bad" });
  });
  it("say how much is missing, never a negative amount", () => {
    const short = state({ log: [...log, bought(WED, "c", 650)] });
    expect(cardsOf(short, "2027-01")[0]).toEqual({ name: "Short", value: "$50", note: "$650 worse than by Dec 6", tone: "bad" });
    expect(JSON.stringify(cardsOf(short, "2027-01"))).not.toMatch(/-\$|%/);
  });
  it("average spending over the days that have happened", () => {
    expect(card(state({ log }), "Spent", "2027-01")).toEqual({ name: "Spent", value: "$300", note: "$50 a day on average" }); // 6 days
    expect(card(state({ log: [bought("2026-12-02", "a", 310)] }), "Spent", "2026-12")?.note).toBe("$10 a day on average");
    expect(card(state({ log: [bought("2026-12-02", "a", 310), bought("2026-11-02", "a", 300)] }), "Spent", "2026")?.note).toBe("$10 a day on average"); // 61 days, not 365
  });
  it("say what's waiting to be invested", () => {
    const investGoals = [{ from: "2026-12", amount: 150 }];
    expect(card(state({ log, investGoals }), "Invested", "2027-01")).toEqual({ name: "Invested", value: "$100", note: "$50 waiting to invest" });
    expect(card(state({ log, investGoals }), "Invested", "2026-12")).toEqual({ name: "Invested", value: "$0", note: "$150 was waiting after December" });
    expect(card(state({ log, investGoals: [{ from: "2027-01", amount: 100 }] }), "Invested", "2027-01")?.note).toBe("Goal reached");
    expect(card(state({ log, investGoals: [{ from: "2027-01", amount: 130 }] }), "Invested", "2027-01")?.note).toBe("$30 left of this month's goal");
    expect(card(state({ log }), "Invested", "2027-01")?.note).toBeUndefined();
  });
  it("are only there with something to say", () => {
    expect(cardsOf(state(), "2026-11")).toEqual([]);
    expect(cardsOf(state({ log: [pay(WED, 100)] }), "2027-01").map((c) => c.name)).toEqual(["Left over"]);
    const history = [{ month: "2026-11", totals: { groc: 300 } }]; // no income typed
    expect(cardsOf(state({ history }), "2026-11").map((c) => c.name)).toEqual(["Spent"]);
  });
});

describe("where it went", () => {
  it("has each part's change, also for everything else", () => {
    const month = (m: string, amounts: number[]) => ["groc", "eat", "fun", "shop", "other"].map((id, i) => bought(`${m}-02`, "x", amounts[i], id));
    const s = state({ log: [...month("2026-12", [50, 40, 10, 5, 8]), ...month("2027-01", [40, 60, 10, 7, 2])], categories: [...stateWith({ bills: [] }).categories] });
    expect(slices(s, "2027-01", compare(s, "2027-01", WED)).map((p) => [p.name, p.change])).toEqual([["Eating out", 20], ["Groceries", -10], ["Fun", 0], ["Shopping", 2], ["Other", -6]]);
  });
  it("marks what's new, and says nothing without anything to compare", () => {
    const s = state({ log: [bought("2026-12-02", "a", 10, "groc"), bought(WED, "b", 5, "eat")] });
    expect(slices(s, "2027-01", compare(s, "2027-01", WED))[0].change).toBe("new");
    expect(slices(s, "2026-12", compare(s, "2026-12", WED))[0].change).toBeNull();
  });
  it("adds up a whole year, typed months included", () => {
    const s = state({ log: [bought("2026-12-02", "a", 10.1, "groc")], history: [{ month: "2026-11", totals: { groc: 20.2, eat: 5 } }] });
    expect(slices(s, "2026", null).map((p) => [p.name, p.amount])).toEqual([["Groceries", 30.3], ["Eating out", 5]]);
    expect(totalsOf(s, "2026").spent).toBe(35.3);
  });
});

describe("top places", () => {
  it("adds up spellings of one store, takes off money back, and leaves out bills", () => {
    const log = [bought(WED, "Trader Joe's", 30), bought(WED, "trader joes", 20), bought(WED, "Trader Joes", -5), bought(WED, "tacos", 40), bought(WED, "gym", 9), bought(WED, "tea", 3), bought(WED, "purchase", 99), bought(WED, "Rent", 500, "other", "bill"), put(WED, 200)];
    expect(topPlaces(state({ log }), "2027-01")).toEqual([{ name: "Trader Joe's", amount: 45, visits: 2 }, { name: "Tacos", amount: 40, visits: 1 }, { name: "Gym", amount: 9, visits: 1 }]);
    expect(topPlaces(state({ log }), "2027")).toHaveLength(3);
    expect(topPlaces(state({ log }), "2026")).toEqual([]);
  });
});

describe("when you spend", () => {
  it("lays a month out from Monday, darker for more", () => {
    const log = [bought("2027-01-01", "a", 5), bought("2027-01-02", "b", 10), bought("2027-01-04", "c", 20), bought("2027-01-05", "d", 900), bought("2027-01-01", "Rent", 500, "other", "bill")];
    const rows = heat(state({ log }), "2027-01", WED);
    expect(rows).toHaveLength(5);
    expect(rows[0].cells.map((c) => c && c.text)).toEqual([null, null, null, null, "1", "2", "3"]);
    expect(rows.flatMap((r) => r.cells).filter((c) => c?.level !== undefined).slice(0, 7).map((c) => c!.level)).toEqual([1, 2, 0, 3, 4, 0, null]);
    expect(rows[0].cells[5]!.label).toBe("Sat, Jan 2: $10");
    expect(rows.every((r) => r.cells.length === 7)).toBe(true);
  });
  it("really leaves out rent and repeats, also when they're added by hand", () => {
    const repeat = { ...makeBill("n", "Netflix", 15, "month", "2027-02-01"), into: "fun" };
    const rent = { ...INVEST, id: "home", name: "Rent", type: "spending" as const };
    const s = state({
      bills: [INVEST, rent, repeat],
      log: [bought("2027-01-01", "Rent", 500, "home", "bill"), bought("2027-01-02", "landlord", 500, "home"), bought("2027-01-03", "January rent", 500, "other"), bought("2027-01-04", "netflix", 15, "fun"), bought("2027-01-05", "tacos", 9)],
    });
    const spent = heat(s, "2027-01", WED).flatMap((r) => r.cells).filter((c) => c?.level).map((c) => c!.label);
    expect(spent).toEqual(["Tue, Jan 5: $9"]);
    expect(topPlaces(s, "2027-01").map((p) => p.name)).toEqual(["Tacos"]);
    expect(heat({ ...s, log: s.log.slice(0, 4) }, "2027-01", WED)).toEqual([]);
  });
  it("is empty without purchases", () => {
    expect(heat(state({ history: [{ month: "2026-12", totals: { groc: 9 } }] }), "2026-12", WED)).toEqual([]);
  });
  const saturdays = ["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"].map((d) => bought(d, "out", 40));
  it("names the day that's well above the others", () => {
    const log = [...saturdays, bought("2026-12-07", "x", 6), bought("2026-12-16", "y", 5)];
    expect(bigDay(state({ log }), "2026-12", WED)).toBe("Saturdays are your big days: $40 on average, $0 on other days.");
    expect(bigDay(state({ log }), "2026", WED)).toMatch(/^Saturdays/);
    expect(heat(state({ log }), "2026", WED)).toMatchObject([{ name: "Dec", cells: { 5: { label: "Saturdays in December: $40 on average", level: 4 } } }]);
  });
  it("isn't fooled by one big purchase or too little to go on", () => {
    const even = Array.from({ length: 28 }, (_, i) => bought(`2026-12-${String(i + 1).padStart(2, "0")}`, "x", 10));
    expect(bigDay(state({ log: even }), "2026-12", WED)).toBeNull();
    const once = [bought("2026-12-09", "laptop", 900), ...["01", "03", "04", "05", "06"].map((d) => bought(`2026-12-${d}`, "x", 5))];
    expect(bigDay(state({ log: once }), "2026-12", WED)).toBeNull();
    expect(bigDay(state({ log: saturdays }), "2026-12", WED)).toBeNull();
  });
});

describe("investing in a year", () => {
  it("adds up each month's goal, months to come included", () => {
    const s = state({ log: [put("2027-01-04", 30)], investGoals: [{ from: "2026-12", amount: 50 }, { from: "2027-03", amount: 100 }] });
    expect(yearInvesting(s, "2027", WED)).toEqual({ invested: 30, goal: 1100, waiting: 20, since: null });
    expect(yearInvesting(s, "2026", WED)).toEqual({ invested: 0, goal: 50, waiting: null, since: "December" });
    expect(yearInvesting(state(), "2027", WED)).toMatchObject({ goal: 0, waiting: 0 });
  });
});

describe("the forecast's tip", () => {
  const tip = (s: NudgeState) => {
    const found = outlook(s, WED);
    return found?.forecast ? found.tip : null;
  };
  const amount = (text: string) => Number(text.split("$").at(-1)!.replace(",", ""));
  const log = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2027, 0, 6 - i)).toISOString().slice(0, 10)).flatMap((d) => [bought(d, "tacos", 12), bought(d, "walmart", 30, "groc")]);
  it("cuts about a quarter of the biggest thing that isn't a need, and adds up", () => {
    const s = state({ log, balance: 9000 });
    expect(tip(s)).toMatch(/^Cut eating out by \$20\/week → \$[\d,]+$/);
    const found = outlook(s, WED);
    // 130 days to May 15, today included, at $20 a week.
    expect(amount(tip(s)!) - amount(found?.forecast ? found.value : "")).toBeGreaterThanOrEqual(370);
    expect(amount(tip(s)!) - amount(found?.forecast ? found.value : "")).toBeLessThanOrEqual(373);
  });
  it("says how much longer money lasts when it still runs out", () => {
    expect(tip(state({ log, balance: 1500, incomes: [] }))).toMatch(/^Cut eating out by \$20\/week → lasts until \w+ \d+$/);
  });
  it("starts from the limits before there's history, and leaves out tiny ones", () => {
    expect(tip(stateWith({ budget: null, investGoals: [] }))).toMatch(/^Cut eating out by \$10\/week/);
    expect(tip(state({ log, end: "2027-01-12" }))).toBeNull();
    expect(tip(state({ categories: [makeBill("r", "Rent", 500, "month", "2027-02-01"), ...stateWith({ bills: [] }).categories.map((c) => ({ ...c, amount: c.id === "groc" ? 90 : 0 }))] }))).toBeNull();
  });
});

it("notes for a year come from finished months", () => {
  const s = state({ log: [bought("2026-10-03", "shoes", 80, "shop"), bought("2026-11-03", "walmart", 50, "groc"), bought("2026-12-03", "aldi", 20, "groc")] });
  expect(yearNotes(s, "2026", WED).map((n) => n.text)).toEqual([
    "You spent the most in October, $80, and the least in December, $20.",
    "Groceries was your biggest cost in 2 of 3 finished months.",
    "Your biggest single purchase was Shoes, $80 on Oct 3.",
  ]);
  expect(yearNotes(state(), "2026", WED)).toEqual([]);
});
