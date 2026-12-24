/** Invest goal, entries for any date, the move to one budget, and what the screens say. */
import { describe, expect, it } from "vitest";
import { deleteLogItem, deleteMonth, editLogItem, setBudget, setInvestGoal } from "./actions";
import { addEntry, choices, dateProblem, suggest, type Entry } from "./entry";
import { outlook } from "./dashboard";
import { bought, stateWith, WED } from "./fixtures";
import { budgetPerWeek, paceKnown, usualPerWeek } from "./forecast";
import { monthSpending, savePastMonth } from "./history";
import { investing } from "./invest";
import { entriesByDay, entryText, keptShare, notes, recap, recapDue, streak, whereItWent, yearBars } from "./month-view";
import { catchUp, makeBill, makeRepeating, upcoming } from "./schedule";
import { loadState, readState, SAFE_COPY, saveState, STORAGE_KEY, type NudgeState } from "./state";
import { upgrade } from "./upgrade";

const INVEST = { id: "inv", name: "Index fund", amount: 0, per: "month" as const, type: "investing" as const };
/** After the upgrade: names only, no budget. */
const state = (changes: Partial<NudgeState> = {}): NudgeState => {
  const base = stateWith({ bills: [], budget: null, investGoals: [], ...changes });
  return { ...base, categories: changes.categories ?? [INVEST, ...base.categories.map((c) => ({ ...c, amount: 0 }))] };
};
const forecastLine = (s: NudgeState, today: string) => {
  const found = outlook(s, today);
  return found.forecast ? `${found.label} ${found.value}` : found.text;
};
const entry = (changes: Partial<Entry>): Entry => ({ segment: "spent", amount: 10, name: "", category: "groc", date: WED, repeat: "never", ...changes });
const added = (before: NudgeState, changes: Partial<Entry>, today = WED) => {
  const next = addEntry(before, entry(changes), today);
  return { next, items: next.log.slice(before.log.length), moved: Math.round((next.balance - before.balance) * 100) / 100 };
};
const put = (date: string, amount: number) => bought(date, "vanguard", amount, "inv", "saving");

describe("invest goal", () => {
  const goals = [{ from: "2027-01", amount: 100 }];
  it("carries what wasn't invested into the next month, and on", () => {
    const s = state({ investGoals: goals, log: [put("2027-01-20", 30)] });
    expect(investing(s, "2027-01")).toEqual({ goal: 100, invested: 30, waiting: 0, left: 70 });
    expect(investing(s, "2027-02")).toEqual({ goal: 100, invested: 0, waiting: 70, left: 100 });
    expect(investing(s, "2027-03")).toMatchObject({ waiting: 170, left: 100 });
  });
  it("pays off what's waiting first, and extra doesn't count for later months", () => {
    const some = state({ investGoals: goals, log: [put("2027-02-03", 120)] });
    expect(investing(some, "2027-02")).toMatchObject({ waiting: 0, left: 80 });
    const extra = state({ investGoals: goals, log: [put("2027-01-03", 500)] });
    expect(investing(extra, "2027-02")).toMatchObject({ waiting: 0, left: 100 });
  });
  it("sets both aside, so neither can be spent", () => {
    const held = upcoming(state({ investGoals: goals, end: "2027-03-15", incomes: [] }), "2027-02-10");
    expect(held.map((e) => [e.date, e.amount, e.name])).toEqual([["2027-02-10", -100, "Waiting to invest"], ["2027-02-28", -100, "Invest goal"]]);
  });
  it("doesn't set aside twice what invests itself", () => {
    const auto = { ...makeBill("a", "Index fund", 60, "month", "2027-01-15", "investing"), into: "inv" };
    const s = state({ investGoals: goals, end: "2027-01-31", incomes: [] });
    expect(upcoming({ ...s, categories: [auto, ...s.categories] }, WED).map((e) => [e.date, e.amount])).toEqual([["2027-01-15", -60], ["2027-01-31", -40]]);
  });
  it("only changes from this month on, and can let go of what's waiting", () => {
    const today = "2027-02-10";
    const raised = setInvestGoal(state({ investGoals: goals }), 300, today);
    expect(investing(raised, "2027-02")).toMatchObject({ goal: 300, waiting: 100, left: 300 });
    const letGo = setInvestGoal(raised, 300, today, true);
    expect(investing(letGo, "2027-02")).toMatchObject({ waiting: 0, left: 300 });
    expect(investing(setInvestGoal(letGo, 50, today), "2027-02")).toMatchObject({ waiting: 0, left: 50 });
    expect(investing(setInvestGoal(raised, 0, today), "2027-03")).toMatchObject({ goal: 0, waiting: 100, left: 0 });
  });
  it("is nothing without a goal", () => expect(investing(state(), "2027-02")).toEqual({ goal: 0, invested: 0, waiting: 0, left: 0 }));
});

describe("adding", () => {
  it("takes a purchase off the balance, and remembers a category that was tapped", () => {
    const { next, items, moved } = added(state(), { name: "Corner Deli", amount: 12.5, category: "eat", picked: true });
    expect(items).toMatchObject([{ text: "Corner Deli", amount: 12.5, category: "eat", date: WED }]);
    expect(moved).toBe(-12.5);
    expect(suggest(next, "spent", "corner deli")).toBe("eat");
  });
  it("picks the category from past entries first, and only one that fits", () => {
    const s = state({ log: [bought(WED, "walmart", 5, "shop")] });
    expect(suggest(s, "spent", "Walmart")).toBe("shop");
    expect(suggest(state(), "spent", "Walmart")).toBe("groc");
    expect(suggest(s, "invest", "Walmart")).toBeNull();
    expect(suggest(s, "spent", " ")).toBeNull();
  });
  it("without a category waits to be sorted", () => {
    expect(added(state(), { category: null }).items).toMatchObject([{ text: "purchase", category: "other", unsorted: true }]);
  });
  it("counts from the day setup finished, and before that only looks back", () => {
    expect(added(state(), { date: "2027-01-04" })).toMatchObject({ moved: -10 });
    const old = added(state(), { date: "2025-03-09" });
    expect(old.moved).toBe(0);
    expect(old.items[0].historyOnly).toBe(true);
    expect(monthSpending(old.next, "2025-03").spent).toBe(10);
    expect(deleteLogItem(old.next, old.items[0].id, WED).balance).toBe(3000);
  });
  it("moves the balance when a wrong date is corrected across that day", () => {
    const { next, items: [item] } = added(state(), { date: "2025-03-09" });
    const fixed = editLogItem(next, item.id, { ...item, date: "2027-01-05" }, WED);
    expect(fixed.balance).toBe(2990);
    expect(editLogItem(fixed, item.id, { ...item, date: "2025-03-09" }, WED).balance).toBe(3000);
  });
  it("adds to a month whose totals were typed in, until they're typed again", () => {
    const typed = state({ history: [{ month: "2026-11", totals: { groc: 200 } }], log: [bought("2026-11-02", "older", 7, "groc")] });
    const { next } = added(typed, { date: "2026-11-20" });
    expect(monthSpending(next, "2026-11").spent).toBe(210);
    expect(monthSpending(savePastMonth(next, "2026-11", { groc: 215 }), "2026-11").spent).toBe(215);
  });
  it("logs money in from an income, and money back into its category", () => {
    const pay = added(state(), { segment: "in", category: "pay", amount: 400 });
    expect(pay).toMatchObject({ moved: 400, items: [{ text: "Pay", amount: -400, kind: "income", source: "pay", byHand: true }] });
    expect(added(state(), { segment: "in", category: null, name: "Grandma", amount: 50 })).toMatchObject({ moved: 50, items: [{ text: "Grandma", kind: "income" }] });
    expect(added(state(), { segment: "in", refund: true, category: "shop", amount: 20 })).toMatchObject({ moved: 20, items: [{ amount: -20, category: "shop" }] });
  });
  it("invests, making a category for it if there isn't one", () => {
    const { next, items } = added(state({ categories: stateWith({ bills: [] }).categories }), { segment: "invest", category: null, amount: 40 });
    expect(items).toMatchObject([{ kind: "saving", amount: 40 }]);
    expect(monthSpending(next, "2027-01")).toMatchObject({ invested: 40, spent: 0 });
    expect(choices(next, "invest").map((c) => c.name)).toEqual(["Investments"]);
  });
  it("fills in a repeat since its first date, counting only what the balance didn't know", () => {
    const { next, items, moved } = added(state(), { name: "Rent", amount: 500, category: "other", date: "2026-11-05", repeat: "monthly" });
    expect(items.map((l) => [l.date, l.category, l.historyOnly])).toEqual([["2026-11-05", "other", true], ["2026-12-05", "other", true], ["2027-01-05", "other", undefined]]);
    expect(moved).toBe(-500);
    expect(next.categories.find((c) => c.into)).toMatchObject({ name: "Rent", next: "2027-02-05", into: "other", dayOfMonth: 5 });
    expect(catchUp(next, "2027-02-05").state.log.at(-1)).toMatchObject({ text: "Rent", category: "other", amount: 500 });
  });
  it("repeats income too", () => {
    const { next, moved } = added(state({ incomes: [] }), { segment: "in", name: "Job", category: null, amount: 300, date: "2027-01-05", repeat: "biweekly" });
    expect(moved).toBe(300);
    expect(next.incomes).toMatchObject([{ name: "Job", frequency: "biweekly", next: "2027-01-19" }]);
  });
  it("holds a future one until its day, then leaves only the entry", () => {
    const { next, items, moved } = added(state(), { name: "Concert", amount: 90, category: "fun", date: "2027-02-20" });
    expect([items.length, moved]).toEqual([0, 0]);
    expect(upcoming(next, WED)).toContainEqual(expect.objectContaining({ date: "2027-02-20", amount: -90 }));
    const after = catchUp(next, "2027-02-20").state;
    expect(after.log.at(-1)).toMatchObject({ text: "Concert", category: "fun" });
    expect(after.categories.some((c) => c.name === "Concert")).toBe(false);
  });
  it("takes any past date, but says when one can't work", () => {
    expect(dateProblem("2004-05-01", "never", WED)).toBeNull();
    expect(dateProblem("2004-05-01", "weekly", WED)).toMatch(/two years ago/);
    expect(dateProblem("1999-12-31", "never", WED)).toMatch(/2000/);
    expect(dateProblem("2031-01-01", "never", WED)).toMatch(/two years/);
    expect(dateProblem("", "never", WED)).toBe("Pick a date.");
  });
});

describe("the upgrade", () => {
  const old = stateWith({
    categories: [makeBill("rent", "Rent", 500, "month", "2027-01-31"), makeBill("auto", "Roth", 50, "month", "2027-01-15", "investing"), { ...INVEST, amount: 100 }, makeBill("c", "Concert", 90, "once", "2027-03-01"), ...stateWith({ bills: [] }).categories],
    log: [bought(WED, "Rent", 500, "rent", "bill"), bought(WED, "coffee", 5)], history: [{ month: "2026-11", totals: { rent: 500 } }],
  });
  const next = upgrade(old, WED);
  it("turns category amounts into one budget and one invest goal", () => {
    expect(next.budget).toBe(1166.67);
    expect(next.investGoals).toEqual([{ from: "2027-01", amount: 150 }]);
    expect(investing(next, "2027-01").waiting).toBe(0);
  });
  it("keeps every entry, total, balance and payment", () => {
    for (const key of ["log", "history", "balance", "incomes", "goals", "learned", "cardOwed", "end", "cushion"] as const) expect(next[key]).toEqual(old[key]);
    expect(monthSpending(next, "2027-01")).toEqual({ ...monthSpending(old, "2027-01"), byCategory: { ...monthSpending(old, "2027-01").byCategory, "rent-repeat": 0, "auto-repeat": 0 } });
    expect(next.categories.find((c) => c.into === "rent")).toMatchObject({ name: "Rent", amount: 500, next: "2027-01-31", dayOfMonth: 31 });
    expect(next.categories.find((c) => c.id === "c")).toEqual(old.categories.find((c) => c.id === "c"));
  });
  it("leaves the plan the same: same payments, same pace", () => {
    const plan = (s: NudgeState) => {
      const total = new Map<string, number>();
      for (const e of upcoming(s, WED)) total.set(e.date, (total.get(e.date) ?? 0) + e.amount);
      return Array.from(total);
    };
    expect(plan(next)).toEqual(plan(old));
    expect(budgetPerWeek(next)).toBeCloseTo(budgetPerWeek(old), 1);
  });
  it("only happens once, and survives saving", () => {
    expect(upgrade(next, "2027-05-01")).toBe(next);
    expect(readState(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const cleared = setBudget(next, null, WED);
    expect(upgrade(readState(JSON.parse(JSON.stringify(cleared)))!, WED).budget).toBeNull();
  });
  it("keeps a copy of what was saved before, and never replaces it", () => {
    const saved: Record<string, string> = { [STORAGE_KEY]: JSON.stringify({ format: 4, ...old }) };
    const store = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => void (saved[key] = value) };
    const before = saved[STORAGE_KEY];
    const loaded = loadState(store);
    saveState(store, upgrade(loaded.status === "ok" ? loaded.state : old, WED));
    loadState(store);
    expect(saved[SAFE_COPY]).toBe(before);
    const full = { ...store, setItem: () => { throw new Error("full"); } };
    delete saved[SAFE_COPY];
    saved[STORAGE_KEY] = before;
    expect(loadState(full).status).toBe("ok");
  });
});

describe("pace", () => {
  it("takes repeating payments out of the budget", () => {
    const rent = { ...makeBill("r", "Rent", 500, "month", "2027-02-01"), into: "other" };
    expect(budgetPerWeek(state({ budget: 760, categories: [rent] }))).toBeCloseTo(60, 6);
    expect(budgetPerWeek(state({ budget: 100, categories: [rent] }))).toBe(0);
  });
  it("waits for two weeks of entries without a budget", () => {
    expect(paceKnown(state(), WED)).toBe(false);
    expect(forecastLine(state(), WED)).toMatch(/^Set a budget/);
    const log = [bought("2026-12-24", "shoes", 100), bought(WED, "food", 100)];
    expect(usualPerWeek(state({ log }), WED)).toBe(100);
    expect(forecastLine(state({ log }), WED)).toMatch(/^By May 15, at this pace: \$[\d,]+$/);
    expect(forecastLine(state({ log, balance: 50, incomes: [] }), WED)).toMatch(/^At this pace, money runs out around Jan \d+$/);
    expect(forecastLine(state({ end: "2027-01-01" }), WED)).toMatch(/plan ended on Jan 1/);
  });
  it("isn't slowed down by an old month added later", () => {
    const { next } = added(state(), { date: "2025-03-09" });
    expect(paceKnown(next, WED)).toBe(false);
  });
});

describe("the month", () => {
  it("says what share was kept", () => {
    expect(keptShare({ earned: 1200, saved: 340 })).toBe(28);
    expect(keptShare({ earned: 100, saved: -5 })).toBe(-5);
    expect(keptShare({ earned: 0, saved: -5 })).toBeNull();
    expect(keptShare({ earned: null, saved: null })).toBeNull();
  });
  it("groups entries by day, newest first", () => {
    const log = [bought(WED, "coffee", 5), bought("2027-01-05", "tacos", 9), bought(WED, "bus", 2), bought("2027-01-02", "older", 4), bought("2026-12-30", "last year", 1)];
    expect(entriesByDay(state({ log }), "2027-01", WED).map((d) => [d.label, ...d.items.map((l) => l.text)])).toEqual([["Today", "bus", "coffee"], ["Yesterday", "tacos"], ["Saturday, Jan 2", "older"]]);
  });
  it("names entries", () => {
    const s = state();
    expect(entryText(s, bought(WED, "coffee", 5))).toEqual({ title: "Coffee", note: "Eating out" });
    expect(entryText(s, bought(WED, "purchase", 5))).toEqual({ title: "Eating out", note: "" });
    expect(entryText(s, { ...bought(WED, "Pay", -400, "other", "income"), source: "pay" })).toEqual({ title: "Pay", note: "Added by itself" });
    expect(entryText(s, { ...bought(WED, "purchase", 5, "other"), unsorted: true })).toEqual({ title: "Purchase", note: "To sort" });
  });
  it("counts days in a row, by hand only, and forgives today", () => {
    const log = [bought("2027-01-05", "a", 1), bought("2027-01-04", "b", 1), bought("2027-01-02", "c", 1), bought("2027-01-03", "Rent", 1, "other", "bill")];
    expect(streak(state({ log }), WED)).toBe(2);
    expect(streak(state({ log: [...log, bought(WED, "d", 1)] }), WED)).toBe(3);
    expect(streak(state({ log }), "2027-01-08")).toBe(0);
  });
  it("adds the smallest categories together, with Other last", () => {
    const log = [["groc", 50], ["eat", 40], ["fun", 5], ["shop", 4], ["other", 60], ["x", 1]].map(([id, amount]) => bought(WED, "a", amount as number, id as string));
    const s = state({ log });
    const parts = whereItWent({ ...s, categories: [...s.categories, { ...INVEST, id: "x", name: "X", type: "spending" }] }, "2027-01");
    expect(parts.map((p) => [p.name, p.amount])).toEqual([["Groceries", 50], ["Eating out", 40], ["Fun", 5], ["Shopping", 4], ["Everything else", 61]]);
    expect(whereItWent(state(), "2027-01")).toEqual([]);
  });
  it("has at most three notes, comparing the same days", () => {
    const log = [bought("2026-12-03", "coffee", 30), bought("2026-12-20", "coffee", 500), bought(WED, "coffee", 10), bought(WED, "coffee", 10)];
    const found = notes(state({ log }), "2027-01", WED).map((n) => n.text);
    expect(found).toHaveLength(3);
    expect(found[0]).toBe("You've spent $20 so far, $10 less than by this day in December.");
    expect(found[1]).toBe("Coffee: 2 times, $20 in total.");
    expect(notes(state({ log }), "2026-12", WED)[0].text).toBe("Coffee: 2 times, $530 in total.");
    expect(notes(state(), "2027-01", WED)).toEqual([]);
  });
  it("offers a monthly charge inside the category it was in", () => {
    const log = [bought("2026-12-01", "spotify", 6, "fun"), bought("2026-12-31", "Spotify", 6, "fun"), ...Array.from({ length: 8 }, (_, i) => bought("2027-01-05", `x${i}`, 1))];
    expect(notes(state({ log }), "2027-01", WED)[0].offer?.category).toMatchObject({ name: "Spotify", into: "fun" });
  });
  it("draws In and Spent for a year", () => {
    const s = state({ log: [bought(WED, "a", 90), { ...bought(WED, "Pay", -400, "other", "income"), source: "pay" }] });
    const { months, ticks } = yearBars(s, "2027", WED);
    expect(months[0]).toEqual({ month: "2027-01", earned: 400, spent: 90, empty: false, future: false });
    expect(months[1]).toMatchObject({ empty: true, future: true });
    expect(ticks).toEqual([0, 200, 400]);
  });
});

it("deletes everything in one month, and gives the balance back only what it took", () => {
  const start = state({ log: [bought("2025-11-30", "keep", 1)], history: [{ month: "2025-12", totals: { groc: 50 } }, { month: "2025-11", totals: { groc: 5 } }] });
  const old = added(start, { date: "2025-12-09" }).next;
  const gone = deleteMonth(old, "2025-12", WED);
  expect(gone).toMatchObject({ balance: 3000, history: [{ month: "2025-11" }], log: [{ text: "keep" }] });
  expect(monthSpending(gone, "2025-12").source).toBeNull();
  const recent = added(state(), { date: "2027-01-05" }).next;
  expect(deleteMonth(recent, "2027-01", WED).balance).toBe(3000);
});

it("a whole past month counts like entries everywhere, without touching the balance or plan", () => {
  const before = state();
  const next = savePastMonth(before, "2026-11", { groc: 240, eat: 60, inv: 100 }, { pay: 1000 });
  expect({ ...next, history: [] }).toEqual(before);
  expect(monthSpending(next, "2026-11")).toMatchObject({ earned: 1000, spent: 300, invested: 100, saved: 600 });
  expect(whereItWent(next, "2026-11").map((p) => [p.name, p.share])).toEqual([["Groceries", 80], ["Eating out", 20]]);
  expect(yearBars(next, "2026", WED).months[10]).toMatchObject({ earned: 1000, spent: 300, empty: false });
  expect(notes(next, "2026-11", WED)[0].text).toBe("Groceries was the biggest part of it: $240, or 80% of spending.");
  const edited = savePastMonth(next, "2026-11", { groc: 200 }, { pay: 1000 });
  expect(edited.history).toHaveLength(1);
  expect(monthSpending(edited, "2026-11")).toMatchObject({ spent: 200, saved: 800 });
  expect(edited.balance).toBe(before.balance);
});

describe("recap", () => {
  const log = [bought("2026-12-10", "Pay", -1000, "other", "income"), bought("2026-12-11", "walmart", 200, "groc"), bought("2026-12-12", "tacos", 50), put("2026-12-20", 40)];
  const s = state({ log, investGoals: [{ from: "2026-12", amount: 100 }] });
  it("shows from the 1st until it's closed, for a week", () => {
    expect(recapDue(s, "2027-01-01")).toBe("2026-12");
    expect(recapDue(s, "2027-01-08")).toBeNull();
    expect(recapDue({ ...s, recapSeen: "2026-12" }, "2027-01-01")).toBeNull();
    expect(recapDue({ ...s, recapSeen: "2026-12" }, "2027-02-01")).toBeNull(); // nothing in January
    expect(recapDue(state(), "2027-01-01")).toBeNull();
  });
  it("has three cards", () => {
    expect(recap(s, "2026-12")).toEqual([
      { title: "In December you kept", amount: 710, note: "71% of the $1,000 that came in." },
      { title: "Most went to Groceries", amount: 200, note: "80% of what you spent." },
      { title: "You invested", amount: 40, note: "$60 of your goal is waiting to invest." },
    ]);
    expect(recap(state({ log: log.slice(1) }), "2026-12")[0]).toMatchObject({ title: "In December you spent", amount: 250 });
  });
});
