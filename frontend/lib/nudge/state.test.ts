import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { exportBackup, importBackup, loadState, readState, saveState, STORAGE_KEY } from "./state";
import { ensureWeek } from "./week";

const store = (initial?: string) => {
  let saved = initial ?? null;
  return { getItem: (key: string) => (key === STORAGE_KEY ? saved : null), setItem: (_: string, value: string) => void (saved = value) };
};
const full = ensureWeek(stateWith({
  log: [bought(WED, "coffee", 5), bought(WED, "not logged", 9, "other", "match"), bought(WED, "venmo", -25, "other", "income")],
  goals: [{ id: "g", name: "Trip", amount: 400, date: "2027-03-10" }],
  plans: [{ id: "p", name: "Refund", amount: 30, direction: "in", date: "2027-02-10" }],
  paydays: ["2027-01-01"], lastMatch: WED, cardOwed: 120.5,
}), WED);

describe("saving", () => {
  it("gets back exactly what was saved", () => {
    const s = store();
    expect(saveState(s, full)).toBe(true);
    expect(loadState(s)).toEqual({ status: "ok", state: full });
  });
  it("still reads data saved before cards were added", () => {
    const { cardOwed, ...old } = full;
    expect(readState(old)).toEqual({ ...full, cardOwed: null });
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

describe("backup file", () => {
  it("restores everything", () => {
    const file = exportBackup(full, WED);
    expect(file.fileName).toBe("nudge-backup-2027-01-06.json");
    expect(importBackup(file.text)).toEqual({ state: full });
  });
  it("refuses other files and other versions", () => {
    for (const text of ["hello", "[]", "null", '{"app":"else"}']) expect(importBackup(text)).toEqual({ error: "That isn't a Nudge backup file." });
    expect(importBackup('{"app":"nudge","version":2}')).toEqual({ error: "That backup was made by a different version of Nudge." });
  });
  it.each([
    ["a bad date", { end: "2027-02-31" }], ["a far-off date", { end: "9999-12-31" }], ["a negative card balance", { cardOwed: -5 }], ["a negative bill", { bills: [{ ...full.bills[0], amount: -5 }] }],
    ["a monthly bill with no day", { bills: [{ ...full.bills[0], dayOfMonth: undefined }] }], ["a missing list", { log: undefined }],
  ])("refuses one with %s", (_, change) => {
    const text = JSON.stringify({ app: "nudge", version: 1, state: { ...full, ...change } });
    expect(importBackup(text)).toEqual({ error: "That backup is damaged, so nothing was changed." });
  });
  it("always has Other, and sends lost purchases there", () => {
    const state = readState({ ...full, envelopes: [], log: [bought(WED, "coffee", 5, "gone")] })!;
    expect(state.envelopes.map((e) => e.id)).toEqual(["other"]);
    expect(state.log[0].envelope).toBe("other");
  });
});
