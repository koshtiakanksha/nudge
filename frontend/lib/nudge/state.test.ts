import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { backupDue, exportBackup, importBackup, loadState, readState, OLD_KEYS, saveState, STORAGE_KEY } from "./state";
import { makeRepeating } from "./schedule";
import { ensureWeek } from "./week";

const store = (initial?: string) => {
  let saved = initial ?? null;
  return { getItem: (key: string) => (key === STORAGE_KEY ? saved : null), setItem: (_: string, value: string) => void (saved = value) };
};
const full = ensureWeek(stateWith({
  log: [bought(WED, "coffee", 5), bought(WED, "not logged", 9, "other", "match"), bought(WED, "venmo", -25, "other", "income"), { ...bought(WED, "purchase", 37, "other"), unsorted: true }, { ...bought("2027-01-05", "Grant", -500, "other", "income"), source: "g", historyOnly: true }],
  goals: [{ id: "g", name: "Trip", amount: 400, date: "2027-03-10" }],
  incomes: [makeRepeating("pay", "Pay", 400, "biweekly", "2027-01-15"), { ...makeRepeating("g", "Grant", 500, "once", "2027-01-05"), removed: true }],
  paydays: ["2027-01-01"], lastMatch: WED, cardOwed: 120.5, lastBackup: "2027-01-02", history: [{ month: "2026-11", totals: { groc: 210.5 }, income: { pay: 800, other: 20 } }],
}), WED);

describe("saving", () => {
  it("gets back exactly what was saved", () => {
    const s = store();
    expect(saveState(s, full)).toBe(true);
    expect(loadState(s)).toEqual({ status: "ok", state: full });
  });
  it("still reads data saved before cards, backup dates and history were added", () => {
    const { cardOwed, lastBackup, history, ...old } = full;
    expect(readState(old)).toEqual({ ...full, cardOwed: null, lastBackup: null, history: [] });
  });
  it("tells nothing saved apart from damaged data", () => {
    expect(loadState(store())).toEqual({ status: "empty" });
    expect(loadState(store("{oops"))).toEqual({ status: "unreadable" });
    expect(loadState(store('{"balance":"lots"}'))).toEqual({ status: "unreadable" });
  });
  it("reports storage that can't be used", () => {
    expect(saveState({ getItem: () => null, setItem: () => { throw new Error("full"); } }, full)).toBe(false);
  });
});

describe("moving bills and envelopes into categories", () => {
  const { categories, ...rest } = full;
  const OLD_KEY = OLD_KEYS[1];
  // Exactly what Nudge saved before categories.
  const old = {
    ...rest,
    balance: 1850.75,
    bills: [
      { id: "b1", name: "Rent", amount: 620, frequency: "monthly", next: "2027-01-31", dayOfMonth: 31 },
      { id: "groc", name: "Milk", amount: 9.5, frequency: "weekly", next: "2027-01-09" },
      { id: "b3", name: "Gym", amount: 20, frequency: "biweekly", next: "2027-01-12" },
    ],
    envelopes: [{ id: "groc", name: "Groceries", limit: 75, per: "week" }, { id: "shop", name: "Shopping", limit: 60, per: "month" }, { id: "other", name: "Other", limit: 20, per: "week" }],
    log: [{ id: "l1", date: WED, text: "walmart", amount: 37, envelope: "groc" }, { id: "l2", date: WED, text: "Trip", amount: 90, envelope: "other", kind: "planned" }],
    learned: { walmart: "groc" },
    history: [{ month: "2026-11", totals: { groc: 210.5, shop: 40 } }],
  };
  it("keeps every name, amount, date and past total", () => {
    const state = readState(old)!;
    expect(state.categories).toEqual([
      { id: "b1", name: "Rent", amount: 620, per: "month", type: "spending", next: "2027-01-31", dayOfMonth: 31 },
      { id: "bill-groc", name: "Milk", amount: 9.5, per: "week", type: "spending", next: "2027-01-09" }, // the envelope keeps the id its purchases use
      { id: "b3", name: "Gym", amount: 20, per: "biweekly", type: "spending", next: "2027-01-12" },
      { id: "groc", name: "Groceries", amount: 75, per: "week", type: "spending" },
      { id: "shop", name: "Shopping", amount: 60, per: "month", type: "spending" },
      { id: "other", name: "Other", amount: 20, per: "week", type: "spending" },
    ]);
    expect(state.log).toEqual([{ id: "l1", date: WED, text: "walmart", amount: 37, category: "groc" }, { id: "l2", date: WED, text: "Trip", amount: 90, category: "other", kind: "planned" }]);
    expect(state).toMatchObject({ balance: 1850.75, learned: old.learned, history: old.history, incomes: old.incomes, goals: old.goals, week: old.week });
    expect(readState(JSON.parse(JSON.stringify(state)))).toEqual(state); // and it doesn't change again
  });
  it("reads the old copy once, and never writes to it", () => {
    const saved: Record<string, string> = { [OLD_KEY]: JSON.stringify(old) };
    const both = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => void (saved[key] = value) };
    const first = loadState(both);
    if (first.status !== "ok") throw new Error("didn't load");
    saveState(both, { ...first.state, balance: 5 });
    expect(saved[OLD_KEY]).toBe(JSON.stringify(old));
    expect(loadState(both)).toMatchObject({ state: { balance: 5 } });
  });
  it("still opens a backup made before the change", () => {
    expect(importBackup(JSON.stringify({ app: "nudge", version: 1, state: old }))).toEqual({ state: readState(old) });
  });
});

describe("moving Coming up items into one-time income and categories", () => {
  const [concert, refund] = [{ id: "p1", name: "Concert", amount: 90, direction: "out", date: "2027-03-15" }, { id: "p2", name: "Refund", amount: 30.5, direction: "in", date: "2027-02-10" }];
  const old = { ...stateWith({ log: [bought(WED, "coffee", 5)], history: [{ month: "2026-11", totals: { groc: 210.5 } }] }), plans: [concert, refund] };
  const { plans, ...rest } = old;
  it("keeps every name, amount and date, and everything else", () => {
    const state = readState(JSON.parse(JSON.stringify(old)))!;
    expect(state).toEqual({
      ...rest,
      incomes: [...rest.incomes, { id: "p2", name: "Refund", amount: 30.5, frequency: "once", next: "2027-02-10" }],
      categories: [...rest.categories.slice(0, -1), { id: "p1", name: "Concert", amount: 90, per: "once", type: "spending", next: "2027-03-15" }, ...rest.categories.slice(-1)],
    });
    expect(readState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
  it("reads the newest old copy, never writes to it, and opens old backups", () => {
    const saved: Record<string, string> = { [OLD_KEYS[0]]: JSON.stringify(old), [OLD_KEYS[1]]: "{older" };
    const all = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => void (saved[key] = value) };
    const loaded = loadState(all);
    expect(loaded).toEqual({ status: "ok", state: readState(old) });
    saveState(all, { ...readState(old)!, balance: 5 });
    expect(saved[OLD_KEYS[0]]).toBe(JSON.stringify(old));
    expect(loadState(all)).toMatchObject({ state: { balance: 5 } });
    expect(importBackup(JSON.stringify({ app: "nudge", version: 2, state: old }))).toEqual({ state: readState(old) });
  });
});

describe("backupDue", () => {
  const due = (lastBackup: string | null, startedOn: string | null = "2026-09-01") => backupDue(stateWith({ lastBackup, startedOn }), WED);
  it("starts the day after a week has passed", () => {
    expect(due("2026-12-30")).toBe(false); // 7 days ago
    expect(due("2026-12-29")).toBe(true); // 8 days ago
  });
  it("counts from setup if there's never been one", () => {
    expect(due(null, "2026-12-30")).toBe(false);
    expect(due(null, "2026-12-29")).toBe(true);
    expect(due(null, null)).toBe(false);
  });
});

describe("backup file", () => {
  it("restores everything, and counts as today's backup", () => {
    const file = exportBackup(full, WED);
    expect(file.fileName).toBe("nudge-backup-2027-01-06.json");
    expect(importBackup(file.text)).toEqual({ state: { ...full, lastBackup: WED } });
  });
  it("refuses other files and other versions", () => {
    for (const text of ["hello", "[]", "null", '{"app":"else"}']) expect(importBackup(text)).toEqual({ error: "That isn't a Nudge backup file." });
    expect(importBackup('{"app":"nudge","version":99}')).toEqual({ error: "That backup was made by a different version of Nudge." });
  });
  it.each([
    ["a bad date", { end: "2027-02-31" }], ["a far-off date", { end: "9999-12-31" }], ["a past month that isn't one", { history: [{ month: "2026-13", totals: {} }] }], ["a negative past total", { history: [{ month: "2026-11", totals: { eat: -1 } }] }], ["a negative card balance", { cardOwed: -5 }], ["a negative bill", { categories: [{ ...full.categories[0], amount: -5 }] }],
    ["a monthly bill with no day", { categories: [{ ...full.categories[0], dayOfMonth: undefined }] }], ["a missing list", { log: undefined }],
  ])("refuses one with %s", (_, change) => {
    const text = JSON.stringify({ app: "nudge", version: 3, state: { ...full, ...change } });
    expect(importBackup(text)).toEqual({ error: "That backup is damaged, so nothing was changed." });
  });
  it("always has Other, and sends lost purchases there", () => {
    const state = readState({ ...full, categories: [], log: [bought(WED, "coffee", 5, "gone")] })!;
    expect(state.categories.map((e) => e.id)).toEqual(["other"]);
    expect(state.log[0].category).toBe("other");
  });
});
