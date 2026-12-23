import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { makeRepeating } from "./schedule";
import { goEasyText, hero, loggedText, matchText, reasonFor, recentItems } from "./week-view";
import { replanWeek, thisWeek } from "./week";

const END = "2027-05-15";
const base = { planned: 113, spent: 40.5, left: 72.5, start: "2027-01-04", reason: null, goEasy: null };

describe("hero", () => {
  it("rounds what's left down", () => {
    expect(hero(base, END)).toEqual({ label: "Left to spend this week", amount: "$72", note: "of $113 for Monday to Sunday · $40.50 spent", over: false });
  });
  it("shows overspending, rounded up", () => {
    expect(hero({ ...base, spent: 120.2, left: -7.2 }, END)).toMatchObject({ label: "Over this week's plan by", amount: "$8", over: true });
  });
  it("names the days of a short week", () => {
    expect(hero({ ...base, start: WED }, END).note).toContain("for Wednesday to Sunday");
    expect(hero({ ...base, start: "2027-01-10" }, END).note).toContain("for Sunday ·");
    expect(hero(base, "2027-01-08").note).toContain("for Monday to Friday");
  });
});

describe("goEasyText", () => {
  const tight = (balance: number) => thisWeek(stateWith({
    balance, incomes: [makeRepeating("p", "Pay", 1500, "biweekly", "2027-01-09")], bills: [makeRepeating("r", "Rent", 560, "monthly", "2027-01-08")],
  }), WED).goEasy!;
  it("warns until payday", () => {
    expect(goEasyText(tight(600))).toBe("Go easy until Saturday. Your balance dips to $40 on Friday, so try not to spend before then.");
    expect(goEasyText(tight(700))).toBe("Go easy until Saturday. Your balance dips to $140 on Friday, so spend $40 at most before then.");
  });
});

describe("reasonFor", () => {
  const dollars = (text: string) => Number(text.replace(/[$,+]/g, "").replace("−", "-"));
  it("lists steps that add up to the total", () => {
    const state = replanWeek(stateWith({ balance: 1850.75 }), WED);
    const reason = reasonFor(thisWeek(state, WED), state.end)!;
    expect(reason.rows).toHaveLength(4);
    expect(reason.rows.reduce((sum, row) => sum + dollars(row.amount), 0)).toBeCloseTo(dollars(reason.total.amount), 2);
    expect(reason.notes[0]).toBe(`That's about $${Math.floor(state.week!.reason!.perWeek)} a week.`);
  });
  it("explains a short first week", () => {
    const state = replanWeek(stateWith({ startedOn: WED }), WED);
    expect(reasonFor(thisWeek(state, WED), state.end)!.notes[0]).toContain(`or $${state.week!.amount} for these 5 days`);
  });
  it("says so when nothing is safe to spend", () => {
    const state = replanWeek(stateWith({ balance: 50, incomes: [] }), WED);
    expect(reasonFor(thisWeek(state, WED), state.end)!.notes).toEqual(["There's nothing safe to spend until more money comes in."]);
  });
});

it("matchText covers missing, extra and equal", () => {
  expect(matchText(30.25)).toBe("$30.25 wasn't logged. It's counted under Other.");
  expect(matchText(-12)).toBe("You have $12 more than Nudge thought. Balance updated.");
  expect(matchText(0.3)).toBe("Spot on. Nothing missing.");
});

it("recentItems puts the newest first", () => {
  const log = [bought("2027-01-05", "a", 1), bought(WED, "b", 1), bought("2027-01-04", "c", 1), bought(WED, "d", 1)];
  expect(recentItems(stateWith({ log }), 3).map((l) => l.text)).toEqual(["d", "b", "a"]);
});

it("loggedText mentions the day, and when it's not this week's", () => {
  expect(loggedText({ amount: 5, date: WED }, "Eating out", WED)).toBe("$5 → Eating out");
  expect(loggedText({ amount: 5.5, date: "2027-01-05" }, "Eating out", WED)).toBe("$5.50 → Eating out on Jan 5");
  expect(loggedText({ amount: 5, date: "2027-01-03" }, "Eating out", WED)).toBe("$5 → Eating out on Jan 3. Not counted in this week");
});
