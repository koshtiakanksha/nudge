/** "Will my money last?". Amounts are easy to check by hand: $20 a day, and March 16 is 70 days from January 6, both included. */
import { describe, expect, it } from "vitest";
import { bought, spending, stateWith, WED } from "./fixtures";
import { cutsFor, lasting, lastingChart, weeklyPace, type Lasting } from "./lasting";
import { makeBill, makeRepeating } from "./schedule";
import type { NudgeState } from "./state";

const END = "2027-03-16";
type Changes = Parameters<typeof stateWith>[0];
const state = (changes: Changes = {}): NudgeState => stateWith({ bills: [], incomes: [], budget: null, investGoals: [], end: END, balance: 700, log: spending(20), ...changes });
const answer = (changes: Changes = {}) => lasting(state(changes), WED) as Lasting;
const HOME = { id: "home", name: "Rent", amount: 0, per: "month" as const, type: "spending" as const };
const RENT = makeBill("r", "Rent", 600, "month", "2027-02-01");

describe("the pace", () => {
  it("is the real average week, not the limits", () => {
    expect(weeklyPace(state(), WED)).toEqual({ perWeek: 140, from: "spent" });
  });
  it("starts from the limits, and waits without them", () => {
    const log = spending(20).slice(0, 13);
    expect(weeklyPace(state({ log }), WED)).toEqual({ perWeek: 153.85, from: "limits" });
    expect(lasting(state({ log, categories: [] }), WED)).toBe("early");
  });
  it("leaves out what already repeats", () => {
    const gym = makeBill("g", "Gym", 30, "month", "2027-02-03");
    const log = [...spending(20), bought("2027-01-02", "rent", 600, "other"), bought("2027-01-03", "Gym", 30, "other")];
    expect(weeklyPace(state({ bills: [RENT, gym], log }), WED)!.perWeek).toBe(140);
  });
});

describe("running short", () => {
  it("finds the day, and the most a week that makes it", () => {
    expect(answer()).toMatchObject({ runsOut: "2027-02-10", now: 140, target: 70, crossing: 34 });
  });
  it("makes it at the target, and not at a dollar more", () => {
    const found = answer({ bills: [RENT], incomes: [makeRepeating("p", "Pay", 333, "biweekly", "2027-01-15")], balance: 911 });
    expect(found.runsOut).not.toBeNull();
    expect(Math.min(...found.targetLine!)).toBeGreaterThanOrEqual(0);
    const more = found.targetLine!.map((dollars, i) => dollars - (i + 1) / 7);
    expect(Math.min(...more)).toBeLessThan(0);
  });
  it("counts a dip before payday, even if it ends above $0", () => {
    const found = answer({ balance: 200, incomes: [makeRepeating("p", "Pay", 3000, "monthly", "2027-02-01")] });
    expect(found.runsOut).toBe("2027-01-16");
    expect(found.line.at(-1)).toBeGreaterThan(0);
    expect(found.target).toBe(53); // $200 over the 26 days before pay
  });
  it("says so when even $0 a week isn't enough", () => {
    expect(answer({ bills: [RENT], balance: 500 })).toMatchObject({ target: null, targetLine: null, shortAnyway: 700 });
  });
  it("never says to spend $0 less", () => {
    const found = answer({ balance: 1399.5 });
    expect([found.now, found.target]).toEqual([140, 139]);
  });
});

describe("making it", () => {
  it("says what's left", () => {
    expect(answer({ balance: 2000 })).toMatchObject({ runsOut: null, left: 600, target: null, targetLine: null, crossing: null });
    expect(answer({ balance: 1400 })).toMatchObject({ runsOut: null, left: 0 });
  });
  it("takes off savings, investing and goals to come", () => {
    const goals = [{ id: "t", name: "Trip", amount: 300, date: "2027-02-20" }];
    expect(answer({ balance: 2000, goals })).toMatchObject({ left: 300, setAside: 300 });
  });
  it("works on the last day, and stops after it", () => {
    expect(answer({ end: WED })).toMatchObject({ left: 680, line: [680] });
    expect(lasting(state({ end: "2027-01-05" }), WED)).toBe("ended");
  });
});

it("keeps the chart readable when the pace goes far below $0", () => {
  const found = answer({ log: spending(200) });
  const c = lastingChart(found, WED);
  expect(found.line.at(-1)).toBeLessThan(-10000);
  expect(c.ticks[0]).toBeGreaterThanOrEqual(-500);
  expect(c.y(0)).toBeGreaterThan(50);
  expect(c.target!.split(" ")).toHaveLength(70);
});

describe("where to spend less", () => {
  const share = (name: string, perWeek: number, up = 0) => ({ id: name, name, perWeek, up: up ? { amount: up, when: "by Dec 6" } : null });
  it("goes in order, up to half of each, and adds up", () => {
    const less = (amount: number) => cutsFor([share("a", 50.5, 40), share("b", 100), share("c", 20)], amount).map((c) => [c.name, c.less]);
    expect(less(10)).toEqual([["a", 10]]);
    expect(less(60)).toEqual([["a", 25], ["b", 35]]);
    expect(less(120)).toEqual([["a", 50], ["b", 60], ["c", 10]]);
    expect(less(171)).toEqual([["a", 51], ["b", 100], ["c", 20]]); // 50 cents lost to whole dollars
    expect(less(400)).toEqual([]);
  });
  /** January 20. Eating out went up, groceries went down. */
  const LATER = "2027-01-20";
  const log = [
    ...Array.from({ length: 20 }, (_, i) => bought(`2026-12-${String(i + 1).padStart(2, "0")}`, "walmart", 30, "groc")),
    ...Array.from({ length: 20 }, (_, i) => bought(`2027-01-${String(i + 1).padStart(2, "0")}`, "walmart", 20, "groc")),
    ...[4, 8, 12, 16].flatMap((day) => [bought(`2026-12-${String(day).padStart(2, "0")}`, "tacos", 10), bought(`2027-01-${String(day).padStart(2, "0")}`, "tacos", 25)]),
    bought("2026-12-03", "rent", 500, "home"), bought("2027-01-03", "rent", 700, "home"),
  ];
  const found = (changes: Changes = {}) => lasting(state({ bills: [HOME], log, end: "2027-04-30", ...changes }), LATER) as Lasting;
  it("starts with what went up most since last month, and never with rent", () => {
    const { cuts, now, target, tip } = found({ balance: 3500 });
    expect(cuts[0]).toMatchObject({ name: "Eating out", up: { amount: 60, when: "by Dec 20" } });
    expect(cuts.map((c) => c.name)).not.toContain("Rent"); // it went up by $200
    expect(cuts.reduce((sum, c) => sum + c.less, 0)).toBe(now - target!);
    expect(tip).toBeNull();
  });
  it("gives a tip in the same order when money lasts", () => {
    const { tip, left } = found({ balance: 9000 });
    expect(tip).toMatch(/^Cut eating out by \$5\/week → \$[\d,]+$/);
    expect(Number(tip!.split("$").at(-1)!.replace(",", "")) - left).toBeGreaterThan(70); // 101 days at $5 a week
  });
  it("has nothing to say when only fixed costs are left", () => {
    expect(answer({ categories: [HOME], log: spending(20, "home", "rent"), balance: 9000 })).toBe("early");
    expect(answer({ end: "2027-01-12" }).tip).toBeNull();
  });
  it("uses the limits of flexible categories only, before there's history", () => {
    const phone = { ...HOME, id: "ph", name: "Phone", amount: 52 };
    const start = answer({ bills: [phone], log: [] });
    expect(start.pace).toEqual({ perWeek: 153.85, from: "limits" });
    expect(start.fixed).toEqual(["Phone"]);
    expect(start.cuts.map((c) => c.name)).not.toContain("Phone");
  });
  it("takes fixed costs out of one limit for everything", () => {
    const none = stateWith({ bills: [] }).categories.map((c) => ({ ...c, amount: 0 }));
    const s = state({ budget: 1300, categories: [HOME, ...none], log: [bought("2027-01-02", "rent", 520, "home")] });
    expect(weeklyPace(s, WED)).toEqual({ perWeek: 180, from: "limits" }); // $300 and $120 a week
  });
});
