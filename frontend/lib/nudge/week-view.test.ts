import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { makeBill, makeRepeating } from "./schedule";
import { goEasyText, hero, loggedText, matchText, reasonFor, recentItems } from "./week-view";
import { replanWeek, thisWeek } from "./week";

describe("hero", () => {
  // Categories: $140 a week, plus $60 a month.
  const show = (changes = {}, safeLeft = 200) => {
    const state = stateWith(changes);
    return hero(state, { ...thisWeek(state, WED), left: safeLeft }, WED);
  };
  it("shows the category budget, with the safe maximum under it", () => {
    expect(show({ log: [bought(WED, "coffee", 40.5)] })).toEqual({
      label: "Left to spend this week", amount: "$113", note: "of $153 budget · $40.50 spent",
      safe: "You could go up to $200 and still keep your cushion.", warn: false,
    });
  });
  it("changes with the categories, not the balance", () => {
    const categories = [{ id: "other", name: "Other", amount: 80, per: "week" as const, type: "spending" as const }];
    expect(show({ categories }).amount).toBe("$80");
    expect(show({ categories, balance: 9000 }).amount).toBe("$80");
  });
  it("shows overspending rounded up, and what's still safe", () => {
    expect(show({ log: [bought(WED, "shoes", 161.05)] }, 39.9)).toMatchObject({
      label: "Over your budget by", amount: "$8", safe: "You could spend $39 more and still keep your cushion.", warn: true,
    });
  });
  it("warns when the categories are more than is safe", () => {
    expect(show({}, 90)).toMatchObject({ amount: "$153", safe: "That's more than your plan allows. Spend $90 at most to keep your cushion.", warn: true });
    for (const left of [0.5, -20]) expect(show({}, left)).toMatchObject({ safe: "Nothing more is safe to spend this week if you want to keep your cushion.", warn: true });
  });
  it("says when more came back than was spent", () => {
    expect(show({ log: [bought(WED, "refund", -40)] })).toMatchObject({ amount: "$193", note: "of $153 budget · $40 put back" });
  });
  it("doesn't mention a cushion that isn't there", () => {
    expect(show({ cushion: 0 }).safe).toBe("You could go up to $200 and still not run out.");
  });
  it("leaves out last week and planned items", () => {
    expect(show({ log: [bought("2027-01-03", "old", 50), bought(WED, "Trip", 400, "other", "planned")] }).amount).toBe("$153");
  });
});

describe("goEasyText", () => {
  const tight = (balance: number) => thisWeek(stateWith({
    balance, incomes: [makeRepeating("p", "Pay", 1500, "biweekly", "2027-01-09")], bills: [makeBill("r", "Rent", 560, "month", "2027-01-08")],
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
  it("takes off what's been spent, to reach the maximum shown", () => {
    const state = replanWeek(stateWith({ log: [bought(WED, "coffee", 40.5)] }), WED);
    const week = thisWeek(state, WED);
    expect(reasonFor(week, state.end)!.notes[2]).toBe(`You've spent $40.50 this week, so that's $${Math.floor(week.left)} left.`);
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
  expect(loggedText({ amount: -25, date: WED }, "Eating out", WED)).toBe("+$25 → Eating out");
  expect(loggedText({ amount: 5.5, date: "2027-01-05" }, "Eating out", WED)).toBe("$5.50 → Eating out on Jan 5");
  expect(loggedText({ amount: 5, date: "2027-01-03" }, "Eating out", WED)).toBe("$5 → Eating out on Jan 3. Not counted in this week");
});
