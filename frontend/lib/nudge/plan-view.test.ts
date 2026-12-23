import { describe, expect, it } from "vitest";
import { stateWith, WED } from "./fixtures";
import { forecast } from "./forecast";
import { balanceText, chart, dayText, planHeadline, roundUp, setAsidePerWeek, weekRows, comingUpText } from "./plan-view";
import { makeRepeating } from "./schedule";
import { ensureWeek } from "./week";

const headline = (changes = {}) => {
  const state = stateWith(changes);
  return planHeadline(forecast(state, WED)!, state, WED);
};

describe("planHeadline", () => {
  it("says what's left at the end", () => {
    const { title, note, good } = headline();
    expect(title).toMatch(/^You should reach May 15 with \$[\d,]+ left\.$/);
    expect(note).toBe("At your usual $154 a week, plus $15 a week for surprises.");
    expect(good).toBe(true);
  });
  it("points out a tight day", () => {
    expect(headline({ balance: 1850 }).note).toMatch(/It gets tight around \w+ \d+\.$/);
  });
  it("points to the weekly amounts when spending less is enough", () => {
    const { title, note, good } = headline({ balance: 700 });
    expect(title).toMatch(/^Money runs out around /);
    expect(note).toContain("Follow the weekly amounts below");
    expect(good).toBe(false);
  });
  it("is honest when spending less can't fix it", () => {
    expect(headline({ balance: 300, incomes: [] }).note).toContain("You'd need more income or lower bills.");
  });
});

describe("chart", () => {
  const f = forecast(stateWith(), WED)!;
  it("keeps everything inside, with $0 on a gridline", () => {
    const c = chart(f, WED);
    expect(c.ticks).toContain(0);
    expect(c.ticks.length).toBeLessThanOrEqual(6);
    for (const point of `${c.line} ${c.band}`.split(" ")) {
      for (const n of point.split(",").map(Number)) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(100);
      }
    }
    expect(c.months.map((m) => m.label)).toEqual(["Feb", "Mar", "Apr", "May"]);
  });
  it("copes with going below $0, and with a single day", () => {
    const below = chart({ line: [100, -300], low: [90, -500], high: [110, -100] }, WED);
    expect(below.y(0)).toBeGreaterThan(0);
    expect(below.y(0)).toBeLessThan(100);
    expect(chart({ line: [50], low: [40], high: [60] }, WED).line.split(" ").map((p) => p.split(",")[0])).toEqual(["0.00", "100.00"]);
  });
  it("rounds gridlines to tidy numbers", () => {
    expect([3, 60, 410, 500, 1200].map(roundUp)).toEqual([10, 100, 500, 500, 2000]);
  });
  it("describes a day", () => {
    expect(dayText({ ...f, line: [100, 80], low: [90, 50], high: [110, 95] }, WED, 1)).toBe("Jan 7: about $80, likely $50 to $95");
  });
});

it("balanceText says short instead of a minus", () => {
  expect([balanceText(12.9), balanceText(-109.2)]).toEqual(["$12", "$110 short"]);
});

it("setAsidePerWeek spreads a goal, but never over less than a week", () => {
  const goal = (date: string) => ({ id: "g", name: "Trip", amount: 400, date });
  expect(setAsidePerWeek(goal("2027-02-03"), WED)).toBe(100);
  expect(setAsidePerWeek(goal("2027-01-08"), WED)).toBe(400);
});

describe("comingUpText", () => {
  const plain = ensureWeek(stateWith({ incomes: [], bills: [], cushion: 0, balance: 1000, end: "2027-01-17", startedOn: "2027-01-04" }), WED);
  const plan = (amount: number, direction: "in" | "out") => ({ id: "p", name: "Concert", amount, direction, date: "2027-01-12" });
  it("shows the end of the plan and this week, before and after", () => {
    expect(comingUpText(plain, plan(100, "out"), WED)).toMatch(/^End of plan: \$710 → \$610\. This week's maximum: \$500 → \$450\.$/);
    expect(comingUpText(plain, plan(100, "in"), WED)).toContain("This week's maximum: $500 → $550.");
  });
});

describe("weekRows", () => {
  it("lists what happens each week", () => {
    const rows = weekRows(stateWith(), WED, 8);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ label: "Rest of this week", events: "" });
    expect(rows[1]).toMatchObject({ label: "Week of Jan 11", events: "+$400 Pay", warning: null });
    expect(rows[4].events).toBe("−$500 Rent");
  });
  it("warns when a week can't keep the cushion", () => {
    const rows = weekRows(stateWith({ balance: 100, incomes: [], bills: [makeRepeating("r", "Rent", 500, "monthly", "2027-01-20")] }), WED, 8);
    expect(rows[2]).toMatchObject({ amount: "$0", warning: expect.stringMatching(/short of your cushion by /) });
  });
});
