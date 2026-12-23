import { describe, expect, it } from "vitest";
import { saveGoal, saveIncome, answerGoal, bankMoney, deleteLogItem, editLogItem, logIncome, logPurchase, logUnsorted, matchBank, removeCategory, removeIncome, saveCategory, changeStore, forgetStore, setBankMoney, setCardOwed, sortItem, toSort } from "./actions";
import { bought, stateWith, WED } from "./fixtures";
import { categoryFor } from "./quick-add";
import { categoryUse } from "./insights";
import { activeCategories, activeIncomes } from "./categories";
import { forecast } from "./forecast";
import { catchUp, makeBill, makeRepeating } from "./schedule";
import { replanWeek, thisWeek } from "./week";
import { budgetWeek } from "./week-view";

const coffee = { text: "coffee", amount: 5.1, date: WED };

describe("purchases", () => {
  it("come off the balance, and deleting puts it back", () => {
    const after = logPurchase(stateWith(), coffee, "eat", WED);
    expect(after.balance).toBe(2994.9);
    const undone = deleteLogItem(after, after.log[0].id, WED);
    expect(undone.balance).toBe(3000);
    expect(undone.log).toEqual([]);
  });
  it("from before setup don't, because the starting balance already included them", () => {
    const after = logPurchase(stateWith({ startedOn: WED }), { ...coffee, date: "2027-01-05" }, "eat", WED);
    expect(after.balance).toBe(3000);
    expect(deleteLogItem(after, after.log[0].id, WED).balance).toBe(3000);
  });
  it("teach a word its category", () => {
    expect(logPurchase(stateWith(), coffee, "fun", WED, "boots").learned.boots).toBe("fun");
  });
  it("don't change the state passed in", () => {
    const state = stateWith();
    logPurchase(state, coffee, "eat", WED);
    expect(state).toEqual(stateWith());
  });
});

describe("money in", () => {
  const back = { text: "venmo from priya", amount: -25, date: WED };
  const start = replanWeek(stateWith({ log: [bought(WED, "dinner", 30)] }), WED);
  it("goes back in the category, and back to both numbers", () => {
    const after = logPurchase(start, back, "eat", WED);
    expect(after.balance).toBe(start.balance + 25);
    expect(budgetWeek(after, WED).left).toBe(budgetWeek(start, WED).left + 25);
    expect(thisWeek(after, WED)).toMatchObject({ planned: thisWeek(start, WED).planned, left: thisWeek(start, WED).left + 25 });
    expect(categoryUse(after, WED).find((e) => e.category.id === "eat")!.used).toBe(5);
    expect(deleteLogItem(after, after.log[1].id, WED)).toEqual(start);
  });
  it("that's extra leaves the categories alone and is spread over the plan", () => {
    const after = logIncome(start, { ...back, amount: -500 }, WED);
    expect(after.balance).toBe(start.balance + 500);
    expect(budgetWeek(after, WED)).toEqual(budgetWeek(start, WED));
    const raised = thisWeek(after, WED).left - thisWeek(start, WED).left;
    expect(raised).toBeGreaterThan(0);
    expect(raised).toBeLessThan(500);
    expect(deleteLogItem(after, after.log[1].id, WED)).toEqual(start);
  });
});

describe("editLogItem", () => {
  const state = replanWeek(stateWith({ log: [bought(WED, "iced coffee", 5), bought(WED, "coffee", 6)] }), WED);
  const [iced] = state.log;
  const edit = (changes: Partial<typeof iced>, from = state, item = from.log[0]) => editLogItem(from, item.id, { ...item, ...changes }, WED);

  it("changes the amount, and the balance by the difference", () => {
    const after = edit({ amount: 7.5 });
    expect(after.log[0]).toEqual({ ...iced, amount: 7.5 });
    expect(after.balance).toBe(2997.5);
    expect(thisWeek(after, WED).left).toBe(thisWeek(state, WED).left - 2.5);
  });
  it("changes one item's category, and what its word goes to", () => {
    const after = edit({ category: "fun" });
    expect(after.log.map((l) => l.category)).toEqual(["fun", "eat"]);
    expect(categoryFor(after, "coffee")).toBe("fun");
    expect(after.balance).toBe(state.balance);
  });
  it("doesn't free up money by moving a purchase to last week", () => {
    const after = edit({ date: "2027-01-03", amount: 100 }, stateWith({ ...state, startedOn: "2026-12-28" }));
    expect(after.balance).toBe(2905);
    expect(thisWeek(after, WED).spent).toBe(6);
    expect(thisWeek(after, WED).planned).toBeLessThan(thisWeek(state, WED).planned);
  });
  it("puts the money back if the new date is before setup", () => {
    expect(edit({ date: "2027-01-03" }).balance).toBe(3005);
  });
  it("learns nothing from a bank match or money back", () => {
    const matched = matchBank(stateWith(), 2970, WED).state;
    expect(edit({ category: "groc" }, matched)).toMatchObject({ learned: matched.learned, log: [{ category: "groc" }] });
    const refund = logPurchase(stateWith(), { text: "coffee refund", amount: -5, date: WED }, "eat", WED);
    expect(edit({ category: "fun", amount: -8 }, refund)).toMatchObject({ learned: refund.learned, balance: 3008 });
  });
  it("changes extra money without giving it a category", () => {
    const paid = logIncome(state, { text: "grant", amount: -100, date: WED }, WED);
    const after = edit({ amount: -500, category: "fun" }, paid, paid.log[2]);
    expect(after).toMatchObject({ balance: 3500, learned: state.learned });
    expect(after.log[2]).toMatchObject({ category: "other", kind: "income" });
    expect(thisWeek(after, WED).planned).toBeGreaterThan(thisWeek(paid, WED).planned);
  });
});

describe("matchBank", () => {
  it("logs what's missing under Other", () => {
    const { state } = matchBank(stateWith(), 2970, WED);
    expect(state).toMatchObject({ balance: 2970, lastMatch: WED });
    expect(state.log[0]).toMatchObject({ amount: 30, category: "other", kind: "match" });
  });
  it("only updates the balance when there's extra, or cents of difference", () => {
    for (const bank of [3050, 2999.6]) {
      const { state } = matchBank(stateWith(), bank, WED);
      expect(state.balance).toBe(bank);
      expect(state.log).toEqual([]);
    }
  });
});

describe("credit card", () => {
  const plain = replanWeek(stateWith(), WED);
  const withCard = setCardOwed(plain, 200, WED);
  it("counts what's owed as already spent, and leaves the bank alone", () => {
    expect(withCard).toMatchObject({ balance: 2800, cardOwed: 200 });
    expect(bankMoney(withCard)).toBe(3000);
    expect(thisWeek(withCard, WED).planned).toBeLessThan(thisWeek(plain, WED).planned);
  });
  it("can be changed, or removed again", () => {
    expect(setCardOwed(withCard, 150.25, WED).balance).toBe(2849.75);
    expect(setCardOwed(withCard, null, WED)).toEqual(plain);
    expect(setBankMoney(withCard, 1000, WED)).toMatchObject({ balance: 800, cardOwed: 200 });
  });
  it("matches the bank minus the card", () => {
    // $35 put on the card and not logged.
    const { state, unlogged } = matchBank(withCard, 3000, WED, 235);
    expect(unlogged).toBe(35);
    expect(state).toMatchObject({ balance: 2765, cardOwed: 235 });
    expect(state.log[0]).toMatchObject({ amount: 35, kind: "match" });
  });
  it("finds nothing missing after the card is paid off", () => {
    const { state, unlogged } = matchBank(withCard, 2800, WED, 0);
    expect(unlogged).toBe(0);
    expect(state).toMatchObject({ balance: 2800, cardOwed: 0, log: [] });
  });
});

describe("categories", () => {
  const start = replanWeek(stateWith(), WED);
  const invest = { id: "inv", name: "Investing", amount: 100, per: "month" as const, type: "saving" as const };
  const find = (state: typeof start, id: string) => state.categories.find((c) => c.id === id);

  it("are added before Other, and edited in place", () => {
    const added = saveCategory(start, invest, WED);
    expect(added.categories.slice(-2).map((c) => c.id)).toEqual(["inv", "other"]);
    const edited = saveCategory(added, { ...invest, amount: 50 }, WED);
    expect(edited.categories).toHaveLength(added.categories.length);
    expect(find(edited, "inv")!.amount).toBe(50);
  });
  it("change what's safe to spend only if they pay themselves or are saving", () => {
    const planned = (state: typeof start) => thisWeek(state, WED).planned;
    expect(planned(saveCategory(start, { ...find(start, "eat")!, amount: 5 }, WED))).toBe(planned(start));
    expect(planned(saveCategory(start, invest, WED))).toBeLessThan(planned(start));
    expect(planned(saveCategory(start, { ...find(start, "rent")!, amount: 900 }, WED))).toBeLessThan(planned(start));
  });
  it("count money put into saving as saved, not as this week's spending", () => {
    const saving = saveCategory(start, invest, WED);
    const after = logPurchase(saving, { text: "etf", amount: 40, date: WED }, "inv", WED);
    expect(after.log[0].kind).toBe("saving");
    expect(after.balance).toBe(2960);
    expect(thisWeek(after, WED)).toMatchObject({ spent: 0, planned: thisWeek(saving, WED).planned }); // it was already set aside
    expect(budgetWeek(after, WED)).toEqual(budgetWeek(start, WED));
    const moved = editLogItem(after, after.log[0].id, { ...after.log[0], category: "fun" }, WED);
    expect(moved.log[0].kind).toBeUndefined();
    expect(thisWeek(moved, WED).spent).toBe(40);
  });
  it("take what's logged with them when they switch type", () => {
    const log = [bought(WED, "etf", 40, "shop")];
    const saving = saveCategory(stateWith({ log }), { ...find(start, "shop")!, type: "saving" }, WED);
    expect(saving.log[0].kind).toBe("saving");
    expect(saveCategory(saving, find(start, "shop")!, WED).log).toEqual(log);
  });
  it("disappear when removed, unless something was logged in them", () => {
    expect(find(removeCategory(start, "eat", WED), "eat")).toBeUndefined();
    const used = removeCategory(stateWith({ log: [bought(WED, "coffee", 5)] }), "eat", WED);
    expect(find(used, "eat")).toMatchObject({ removed: true });
    expect(used.log[0].category).toBe("eat");
    expect(used.learned.coffee).toBeUndefined();
    expect(categoryFor(used, "coffee")).toBeNull();
  });
  it("stop paying themselves once removed", () => {
    const paid = catchUp(stateWith(), "2027-02-01").state;
    const removed = removeCategory(paid, "rent", "2027-02-01");
    expect(catchUp(removed, "2027-03-01").filled.map((f) => f.name)).not.toContain("Rent");
  });
  it("always include Other", () => {
    expect(removeCategory(start, "other", WED)).toBe(start);
  });
});

describe("To sort", () => {
  const start = replanWeek(stateWith(), WED);
  const state = logUnsorted(logUnsorted(start, { text: "purchase", amount: 37, date: WED }, WED), { text: "purchase", amount: 5, date: "2027-01-05" }, WED);
  const [five, thirtySeven] = toSort(state);
  it("counts an amount as spent right away, under Other", () => {
    expect([five.amount, thirtySeven.amount]).toEqual([5, 37]);
    expect(state.balance).toBe(2958);
    expect(budgetWeek(state, WED).spent).toBe(42);
    expect(thirtySeven).toMatchObject({ category: "other", unsorted: true });
  });
  it("moves one to its category without changing the balance or teaching anything", () => {
    const after = sortItem(state, thirtySeven.id, "groc", WED);
    expect(toSort(after)).toEqual([five]);
    expect(after.log[0]).toEqual({ id: thirtySeven.id, date: WED, text: "purchase", amount: 37, category: "groc" });
    expect(after).toMatchObject({ balance: 2958, learned: state.learned });
    expect(budgetWeek(after, WED)).toEqual(budgetWeek(state, WED));
  });
  it("can go to Other or saving, or be sorted by editing it", () => {
    expect(toSort(sortItem(state, five.id, "other", WED))).toHaveLength(1);
    const saving = saveCategory(state, { id: "inv", name: "Investing", amount: 50, per: "month", type: "saving" }, WED);
    expect(sortItem(saving, five.id, "inv", WED).log[1]).toMatchObject({ category: "inv", kind: "saving" });
    expect(toSort(editLogItem(state, five.id, { ...five, category: "fun" }, WED))).toHaveLength(1);
    expect(toSort(editLogItem(state, five.id, { ...five, amount: 6 }, WED))).toHaveLength(2);
  });
  it("ignores something already sorted", () => {
    const after = sortItem(state, five.id, "fun", WED);
    expect(sortItem(after, five.id, "eat", WED)).toBe(after);
  });
});

it("a correction to a misspelled store counts for the store", () => {
  const state = stateWith({ log: [bought(WED, "walmrt", 30, "groc")] });
  expect(categoryFor(editLogItem(state, state.log[0].id, { ...state.log[0], category: "shop" }, WED), "walmart")).toBe("shop");
});

describe("a bill that varies", () => {
  const power = makeBill("pow", "Electricity", 50, "month", WED);
  const paid = replanWeek(catchUp(stateWith({ bills: [power] }), WED).state, WED);
  const fix = (amount: number) => editLogItem(paid, paid.log[0].id, { ...paid.log[0], amount }, WED);
  it("pays the estimate, then takes the real amount", () => {
    expect(paid).toMatchObject({ balance: 2950, log: [{ text: "Electricity", amount: 50, category: "pow", kind: "bill" }] });
    const after = fix(63.2);
    expect(after.balance).toBe(2936.8);
    expect(after.log[0]).toMatchObject({ amount: 63.2, category: "pow", kind: "bill" });
    expect(after.categories[0]).toEqual(paid.categories[0]); // the estimate stays for next time
  });
  it("never counts as this week's everyday spending", () => {
    expect(thisWeek(fix(80), WED).spent).toBe(0);
    expect(budgetWeek(fix(80), WED)).toEqual(budgetWeek(paid, WED));
  });
  it("can't be moved to another category by an edit", () => {
    expect(editLogItem(paid, paid.log[0].id, { ...paid.log[0], category: "fun" }, WED).log[0].category).toBe("pow");
  });
});

describe("Did this happen?", () => {
  const state = saveGoal(stateWith(), { id: "t", name: "Trip", amount: 400, date: WED }, WED);
  it("yes takes the money without it counting as everyday spending", () => {
    const after = answerGoal(state, "t", true, WED);
    expect(after).toMatchObject({ balance: 2600, goals: [] });
    expect(thisWeek(after, WED)).toMatchObject({ spent: 0, planned: thisWeek(state, WED).planned });
    expect(deleteLogItem(after, after.log[0].id, WED).balance).toBe(3000);
  });
  it("no frees the money", () => {
    const after = answerGoal(state, "t", false, WED);
    expect(after.balance).toBe(3000);
    expect(thisWeek(after, WED).planned).toBeGreaterThan(thisWeek(state, WED).planned);
  });
});

describe("one time", () => {
  const start = replanWeek(stateWith(), WED);
  const grant = (next: string) => saveIncome(start, makeRepeating("g", "Grant", 500, "once", next), WED);
  const laptop = (next: string) => saveCategory(start, makeBill("lap", "Laptop", 900, "once", next), WED);
  const planned = (state: typeof start) => thisWeek(state, WED).planned;

  it("in the future is part of the plan, and the balance waits", () => {
    expect(grant("2027-02-10")).toMatchObject({ balance: 3000, log: [] });
    expect(planned(grant("2027-02-10"))).toBeGreaterThan(planned(start));
    expect(laptop("2027-02-10")).toMatchObject({ balance: 3000, log: [] });
    expect(planned(laptop("2027-02-10"))).toBeLessThan(planned(start));
  });
  it("in the past only goes in History", () => {
    for (const after of [grant("2026-11-03"), laptop("2026-11-03"), laptop("2027-01-05")]) {
      expect(after.balance).toBe(3000);
      expect(after.week).toEqual(start.week);
      expect(thisWeek(after, WED)).toEqual(thisWeek(start, WED));
      expect(budgetWeek(after, WED)).toEqual(budgetWeek(start, WED));
      expect(forecast(after, WED)).toEqual(forecast(start, WED));
      expect(after.log).toHaveLength(1);
    }
  });
  it("in the past can be corrected or deleted, still without touching the balance", () => {
    const after = laptop("2027-01-05"); // after setup, so only the flag protects the balance
    const [item] = after.log;
    expect(editLogItem(after, item.id, { ...item, amount: 850 }, WED)).toMatchObject({ balance: 3000, week: start.week, log: [{ amount: 850, historyOnly: true }] });
    expect(deleteLogItem(after, item.id, WED)).toMatchObject({ balance: 3000, week: start.week, log: [] });
  });
  it("today changes the balance now", () => {
    expect(grant(WED)).toMatchObject({ balance: 3500, log: [{ kind: "income", source: "g" }] });
    expect(laptop(WED)).toMatchObject({ balance: 2100, log: [{ kind: "bill", category: "lap" }] });
    expect(activeCategories(laptop(WED)).map((c) => c.id)).not.toContain("lap");
  });
  it("happens once, then leaves the list", () => {
    const both = saveCategory(grant("2027-02-10"), makeBill("lap", "Laptop", 900, "once", "2027-02-11"), WED);
    const after = catchUp(both, "2027-05-01").state;
    expect(after.log.filter((l) => l.source === "g").map((l) => [l.date, l.amount])).toEqual([["2027-02-10", -500]]);
    expect(after.log.filter((l) => l.category === "lap").map((l) => [l.date, l.amount])).toEqual([["2027-02-11", 900]]);
    expect(activeIncomes(after).map((i) => i.id)).toEqual(["pay"]);
    expect(catchUp(after, "2027-05-01").state).toBe(after);
    expect(after.paydays).not.toContain("2027-02-10"); // a grant isn't a payday
  });
  it("can move to the past while it's still waiting", () => {
    const after = saveCategory(laptop("2027-02-10"), makeBill("lap", "Laptop", 900, "once", "2026-12-20"), WED);
    expect(after.balance).toBe(3000);
    expect(planned(after)).toBe(planned(start));
    expect(after.log).toMatchObject([{ date: "2026-12-20", historyOnly: true }]);
  });
});

describe("removeIncome", () => {
  it("forgets one that never paid, and keeps one that did for History", () => {
    expect(removeIncome(stateWith(), "pay", WED).incomes).toEqual([]);
    const paid = removeIncome(catchUp(stateWith(), "2027-01-15").state, "pay", "2027-01-15");
    expect(paid.incomes).toMatchObject([{ id: "pay", removed: true }]);
    expect(catchUp(paid, "2027-03-01").filled.map((f) => f.name)).not.toContain("Pay");
  });
});

describe("changing what's already there", () => {
  it("replaces an income in place, and works the plan out again", () => {
    const start = replanWeek(stateWith({ incomes: [makeRepeating("a", "Job", 400, "biweekly", "2027-01-15"), makeRepeating("b", "Tutoring", 50, "weekly", "2027-01-08")] }), WED);
    const after = saveIncome(start, makeRepeating("a", "Campus job", 800, "biweekly", "2027-01-15"), WED);
    expect(after.incomes.map((i) => [i.id, i.name, i.amount])).toEqual([["a", "Campus job", 800], ["b", "Tutoring", 50]]);
    expect(after.balance).toBe(3000);
    expect(after.week!.amount).toBeGreaterThan(start.week!.amount);
  });
  it("moves a waiting one-time income to the past without keeping it in the plan", () => {
    const base = replanWeek(stateWith(), WED);
    const waiting = saveIncome(base, makeRepeating("g", "Grant", 900, "once", "2027-02-10"), WED);
    const after = saveIncome(waiting, makeRepeating("g", "Grant", 900, "once", "2026-12-10"), WED);
    expect(after.week!.amount).toBe(base.week!.amount);
    expect(after.balance).toBe(3000);
    expect(after.incomes.filter((i) => i.id === "g")).toMatchObject([{ removed: true }]);
    expect(after.log).toMatchObject([{ amount: -900, historyOnly: true }]);
  });
  it("replaces a goal in place", () => {
    const state = stateWith({ goals: [{ id: "a", name: "Trip", amount: 300, date: "2027-03-10" }, { id: "b", name: "Bike", amount: 100, date: "2027-04-10" }] });
    expect(saveGoal(state, { id: "a", name: "Trip", amount: 450, date: "2027-03-20" }, WED).goals).toEqual([{ id: "a", name: "Trip", amount: 450, date: "2027-03-20" }, state.goals[1]]);
  });
  it("renames a purchase without touching anything else", () => {
    const state = stateWith({ log: [bought(WED, "cofee", 5)] });
    const after = editLogItem(state, state.log[0].id, { ...state.log[0], text: "coffee" }, WED);
    expect(after).toEqual({ ...state, log: [{ ...state.log[0], text: "coffee" }] });
  });
  it("changes and forgets a remembered store, leaving past purchases alone", () => {
    const state = stateWith({ learned: { walmart: "groc", boots: "shop" }, log: [bought(WED, "walmart", 20, "groc")] });
    const moved = changeStore(state, "walmart", "shop");
    expect(categoryFor(moved, "walmart")).toBe("shop");
    expect(moved.log).toEqual(state.log);
    expect(forgetStore(state, "boots").learned).toEqual({ walmart: "groc" });
  });
});
