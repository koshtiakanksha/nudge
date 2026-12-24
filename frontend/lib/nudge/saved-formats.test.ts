/**
 * Data exactly as each version of Nudge saved it. An update must never lose any
 * of it, so don't change these samples. When the format changes, add one.
 */
import { describe, expect, it } from "vitest";
import { deletePastMonth } from "./actions";
import { monthSpending } from "./history";
import { importBackup, loadState, OLD_KEYS, saveState, STORAGE_KEY } from "./state";

const shared = {
  setupDone: true, startedOn: "2027-01-01", balance: 1850.75, cardOwed: 40, end: "2027-05-15", cushion: 150,
  goals: [{ id: "g", name: "Spring trip", amount: 300, date: "2027-03-10" }],
  learned: { coffee: "eat" }, paydays: ["2027-01-01"], dismissed: ["gym"], week: null, lastMatch: "2027-01-04", lastBackup: "2027-01-03",
};
const job = { id: "i", name: "Campus job", amount: 412.5, frequency: "biweekly", next: "2027-01-15" };
const plans = [{ id: "p1", name: "Concert", amount: 90, direction: "out", date: "2027-02-20" }, { id: "p2", name: "Refund", amount: 30.5, direction: "in", date: "2027-02-25" }];
const categories = [
  { id: "b", name: "Rent", amount: 620, per: "month", type: "spending", next: "2027-01-31", dayOfMonth: 31 },
  { id: "eat", name: "Eating out", amount: 35, per: "week", type: "spending" },
  { id: "other", name: "Other", amount: 20, per: "week", type: "spending" },
];

const v1 = {
  ...shared, incomes: [job], plans,
  bills: [{ id: "b", name: "Rent", amount: 620, frequency: "monthly", next: "2027-01-31", dayOfMonth: 31 }],
  envelopes: [{ id: "eat", name: "Eating out", limit: 35, per: "week" }, { id: "other", name: "Other", limit: 20, per: "week" }],
  log: [{ id: "l", date: "2027-01-05", text: "coffee", amount: 5.25, envelope: "eat" }],
  history: [{ month: "2026-11", totals: { eat: 210.5 } }],
};
const log = [{ id: "l", date: "2027-01-05", text: "coffee", amount: 5.25, category: "eat" }];
const v2 = { ...shared, incomes: [job], plans, categories, log, history: v1.history };
const v3 = {
  ...shared,
  incomes: [job, { id: "p2", name: "Refund", amount: 30.5, frequency: "once", next: "2027-02-25" }],
  categories: [categories[0], categories[1], { id: "p1", name: "Concert", amount: 90, per: "once", type: "spending", next: "2027-02-20" }, categories[2]],
  log, history: v1.history,
};

const v4 = { format: 4, ...v3 };
const v5 = { format: 5, ...v3, budget: 900, investGoals: [{ from: "2027-01", amount: 100 }], recapSeen: "2026-12" };
const v6 = { ...v5, format: 6 };

const browser = (saved: Record<string, string>) => ({ saved, getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => void (saved[key] = value) });

describe.each([["nudge.app.v1", 1, v1], ["nudge.app.v2", 2, v2], ["nudge.app.v3", 3, v3], ["nudge.app.v3", 4, v4], ["nudge.app.v3", 5, v5], ["nudge.app.v3", 6, v6]] as const)("%s, format %i", (key, version, sample) => {
  it("keeps everything when opened, and after saving again", () => {
    const store = browser({ [key]: JSON.stringify(sample) });
    const loaded = loadState(store);
    expect(loaded).toMatchObject({ status: "ok", state: shared });
    if (loaded.status !== "ok") return;
    const { incomes, categories, log, history } = loaded.state;
    expect(incomes.map((i) => [i.name, i.amount, i.next])).toEqual([["Campus job", 412.5, "2027-01-15"], ["Refund", 30.5, "2027-02-25"]]);
    expect(categories.map((c) => [c.name, c.amount, c.next]).sort()).toEqual([["Concert", 90, "2027-02-20"], ["Eating out", 35, undefined], ["Other", 20, undefined], ["Rent", 620, "2027-01-31"]]);
    expect(log).toEqual([{ id: "l", date: "2027-01-05", text: "coffee", amount: 5.25, category: "eat" }]);
    expect(history).toEqual([{ month: "2026-11", totals: { eat: 210.5 } }]);
    saveState(store, loaded.state);
    expect(loadState(store)).toEqual(loaded);
  });
  it("keeps everything from a backup file", () => {
    const store = browser({ [key]: JSON.stringify(sample) });
    const loaded = loadState(store);
    expect(importBackup(JSON.stringify({ app: "nudge", version, exportedOn: "2027-01-05", state: sample }))).toEqual({ state: loaded.status === "ok" && loaded.state });
  });
});

it("keeps the budget, invest goal, and which category a repeat is in", () => {
  const repeat = { id: "n", name: "Netflix", amount: 15, per: "month", type: "spending", next: "2027-01-20", dayOfMonth: 20, into: "eat" };
  const loaded = loadState(browser({ [STORAGE_KEY]: JSON.stringify({ ...v5, categories: [repeat, ...categories] }) }));
  expect(loaded).toMatchObject({ state: { budget: 900, investGoals: v5.investGoals, recapSeen: "2026-12" } });
  expect(loaded.status === "ok" && loaded.state.categories[0]).toEqual(repeat);
});

describe("months typed when totals still replaced entries", () => {
  const at = (id: string, amount: number, more = {}) => ({ id, date: "2026-11-05", text: id, amount, category: "eat", ...more });
  const month = { month: "2026-11", totals: { eat: 200 }, income: { i: 800 } };
  const old = {
    ...v5, history: [month],
    log: [
      at("part of it", 7), at("on top", 10, { onTop: true, historyOnly: true }), at("pay", -400, { kind: "income", source: "i" }),
      at("other bill", 30, { category: "b", kind: "bill", historyOnly: true }), at("goal", 5, { category: "other", kind: "planned" }), { ...at("december", 9), date: "2026-12-01" },
    ],
  };
  const open = (sample: object) => {
    const store = browser({ [STORAGE_KEY]: JSON.stringify(sample) });
    const loaded = loadState(store);
    if (loaded.status !== "ok") throw new Error(loaded.status);
    return { store, state: loaded.state };
  };
  it("come to exactly what they did, and only what was replaced is marked", () => {
    const { store, state } = open(old);
    expect(state.log.filter((l) => l.inTotal).map((l) => l.id)).toEqual(["part of it", "pay"]);
    expect(monthSpending(state, "2026-11")).toMatchObject({ earned: 800, spent: 245 }); // 200 + 10 + 30 + 5
    saveState(store, state);
    expect(loadState(store)).toEqual({ status: "ok", state });
  });
  it("only happens to older data", () => {
    const { state } = open({ ...v6, history: [{ ...month, inBank: true }], log: [at("entry", 7)] });
    expect(state.log[0].inTotal).toBeUndefined();
    expect(state.history[0].inBank).toBe(true);
    expect(monthSpending(state, "2026-11").spent).toBe(207);
  });
  it("count their entries again once the totals are deleted", () => {
    expect(monthSpending(deletePastMonth(open(old).state, "2026-11", "2027-01-06"), "2026-11")).toMatchObject({ earned: 400, spent: 52 });
  });
});

describe("investments", () => {
  const names = ["Investing", "Roth IRA", "S&P index fund", "Emergency fund", "Miracle fund"];
  const aside = names.map((name, i) => ({ id: `s${i}`, name, amount: 50, per: "month", type: "saving" }));
  const types = (sample: object) => {
    const loaded = loadState(browser({ [STORAGE_KEY]: JSON.stringify({ ...sample, categories: [...aside, { ...categories[1], name: "Investment books" }, categories[2]] }) }));
    return loaded.status === "ok" ? loaded.state.categories.map((c) => c.type) : [];
  };
  it("move out of savings by name, once, and never out of spending", () => {
    expect(types(v3)).toEqual(["investing", "investing", "investing", "saving", "saving", "spending", "spending"]);
    expect(types(v4)).toEqual(["saving", "saving", "saving", "saving", "saving", "spending", "spending"]); // the user's own choice by now
  });
});

it("keeps what the user said is fixed or flexible", () => {
  const sample = { ...v6, categories: [{ ...categories[1], fixed: false }, { ...categories[2], fixed: true }] };
  const store = browser({ [STORAGE_KEY]: JSON.stringify(sample) });
  const loaded = loadState(store);
  if (loaded.status !== "ok") throw new Error(loaded.status);
  expect(loaded.state.categories[0].fixed).toBe(false);
  saveState(store, loaded.state);
  expect(loadState(store)).toEqual(loaded);
});

it("always saves in the same place, so no version hides another's numbers", () => {
  expect(STORAGE_KEY).toBe("nudge.app.v3");
  expect(OLD_KEYS).toEqual(["nudge.app.v2", "nudge.app.v1"]);
});

it("doesn't open, or damage, numbers saved by a newer version", () => {
  expect(loadState(browser({ [STORAGE_KEY]: JSON.stringify({ format: 99, ...v3 }) }))).toEqual({ status: "newer" });
  expect(loadState(browser({ [STORAGE_KEY]: "null" }))).toEqual({ status: "unreadable" });
});
