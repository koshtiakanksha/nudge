import { describe, expect, it } from "vitest";
import {
  buildPlan, cutNeeded, defaultEndDate, emptyForm, headline, incomeNote, loadForm, parseMoney, saveForm,
  STORAGE_KEY, type StudentForm,
} from "./student-plan";
import { computeRunway } from "./runway";

const TODAY = "2027-01-11";
const form = (changes: Partial<StudentForm> = {}): StudentForm => ({
  ...emptyForm(TODAY), moneyNow: "500", weeklySpending: "140", endDate: "2027-02-07", ...changes,
});
const income = (nextDate: string, frequency: "once" | "weekly" | "biweekly" | "monthly" = "once") =>
  ({ id: "i", amount: "400", frequency, nextDate });
const inputs = (f: StudentForm) => {
  const plan = buildPlan(f, TODAY);
  if (!plan.ready) throw new Error("not ready");
  return plan.inputs;
};
const says = (f: StudentForm) => headline(computeRunway(inputs(f)), f.endDate, TODAY).text;

describe("parseMoney", () => {
  it.each([["1,200", 1200], ["$45.50", 45.5], [" 0 ", 0], [".5", 0.5], ["", null], ["abc", null], ["1.234", null], ["-5", null]])(
    "%s -> %s", (text, value) => expect(parseMoney(text as string)).toBe(value));
  it("allows a negative balance only when asked", () => expect(parseMoney("-5", true)).toBe(-5));
});

describe("defaultEndDate", () => {
  it.each([
    ["2026-12-22", "2027-05-15"], ["2027-01-11", "2027-05-15"], ["2027-05-15", "2027-08-15"],
    ["2027-09-01", "2027-12-15"], ["2027-12-14", "2027-12-15"],
  ])("%s -> %s", (today, end) => expect(defaultEndDate(today)).toBe(end));
});

describe("buildPlan", () => {
  it("waits for money and weekly spending", () => {
    expect(buildPlan(form({ moneyNow: "" }), TODAY).ready).toBe(false);
    expect(buildPlan(form({ weeklySpending: "" }), TODAY).ready).toBe(false);
  });
  it("leaves out income dated today or earlier", () => {
    expect(inputs(form({ incomes: [income(TODAY)] })).incomeEvents).toEqual([]);
    expect(inputs(form({ incomes: [income("2027-01-12")] })).incomeEvents).toHaveLength(1);
  });
  it("still counts later repeats of income that lands today", () => {
    expect(inputs(form({ incomes: [income(TODAY, "biweekly")] })).incomeEvents.map((e) => e.date)).toEqual(["2027-01-25"]);
  });
  it("counts a bill due today unless it is marked paid today", () => {
    expect(inputs(form({ rent: { amount: "300", day: 11 } })).bills.map((e) => e.date)).toEqual([TODAY]);
    expect(inputs(form({ rent: { amount: "300", day: 11, paidOn: TODAY } })).bills).toEqual([]);
  });
  it("forgets a paid mark by the next month", () => {
    const f = form({ rent: { amount: "300", day: 11, paidOn: "2026-12-11" } });
    expect(inputs(f).bills.map((e) => e.date)).toEqual([TODAY]);
  });
  it("only marks today's bill as paid, not later months", () => {
    const f = form({ endDate: "2027-03-01", rent: { amount: "300", day: 11, paidOn: TODAY } });
    expect(inputs(f).bills.map((e) => e.date)).toEqual(["2027-02-11"]);
  });
  it.each(["2027-01-10", "2030-01-01", ""])("rejects the end date %s", (endDate) => {
    const plan = buildPlan(form({ endDate }), TODAY);
    expect(plan.ready).toBe(false);
    expect(plan.errors.endDate).toBeTruthy();
  });
  it("blocks the answer when an amount can't be read", () => {
    expect(buildPlan(form({ rent: { amount: "3o0", day: 1 } }), TODAY).ready).toBe(false);
  });
  it("works when the semester ends today", () => {
    expect(buildPlan(form({ endDate: TODAY, incomes: [income("2027-01-12", "weekly")] }), TODAY).ready).toBe(true);
  });
});

describe("incomeNote", () => {
  it("explains income that isn't counted", () => {
    expect(incomeNote(income(""), form(), TODAY)).toMatch(/Add a date/);
    expect(incomeNote(income(TODAY), form(), TODAY)).toMatch(/Not counted/);
    expect(incomeNote(income("2027-03-01"), form(), TODAY)).toMatch(/after your end date/);
    expect(incomeNote(income("2027-01-12"), form(), TODAY)).toBeNull();
  });
});

describe("headline", () => {
  it("says what's to spare, rounding down", () => {
    expect(says(form({ weeklySpending: "20" }))).toBe("You'll finish with $420 to spare.");
    expect(says(form({ moneyNow: "500.90", weeklySpending: "20" }))).toBe("You'll finish with $420 to spare.");
  });
  it("handles finishing on nothing", () => {
    expect(says(form({ moneyNow: "560" }))).toBe("You'll just make it, with nothing to spare.");
  });
  it("names the last day that's covered and how short it is", () => {
    // $20/day: $500 covers 25 days, through Feb 4.
    expect(says(form())).toBe("Your money lasts until February 4, 3 days short.");
    expect(says(form({ endDate: "2027-02-25" }))).toBe("Your money lasts until February 4, 3 weeks short.");
  });
  it("handles running out today", () => {
    expect(says(form({ moneyNow: "5" }))).toBe("Your money runs out today, 4 weeks short.");
  });
  it("doesn't claim weeks short when later income recovers it", () => {
    const f = form({ rent: { amount: "300", day: 25 }, incomes: [income("2027-02-01")] });
    expect(says(f)).toBe("You'll be $220 short on January 31, before more money comes in.");
  });
});

describe("cutNeeded", () => {
  it("is the smallest $5 step that makes the money last", () => {
    const cut = cutNeeded(inputs(form()))!;
    expect(cut).toBe(15);
    const at = (c: number) => computeRunway({ ...inputs(form()), weeklySpending: 140 - c }).runOutDate;
    expect(at(cut)).toBeNull();
    expect(at(cut - 5)).not.toBeNull();
  });
  it("is zero when the money already lasts, and null when no cut is enough", () => {
    expect(cutNeeded(inputs(form({ weeklySpending: "20" })))).toBe(0);
    expect(cutNeeded(inputs(form({ rent: { amount: "900", day: 25 } })))).toBeNull();
  });
});

describe("saving", () => {
  const store = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };
  it("round-trips the form", () => {
    const s = store();
    const saved = form({ incomes: [income("2027-02-01")], bills: [{ id: "b", name: "Phone", amount: "25", day: 3 }] });
    saveForm(s, saved);
    expect(loadForm(s, TODAY)).toEqual(saved);
  });
  it("resets an end date that has passed", () => {
    const s = store();
    saveForm(s, form());
    expect(loadForm(s, "2027-02-08")?.endDate).toBe("2027-05-15");
  });
  it.each(["not json", "null", "[]", '{"moneyNow":5}', '{"incomes":[null],"rent":"x"}'])("survives damaged data: %s", (raw) => {
    const s = store();
    s.setItem(STORAGE_KEY, raw);
    const loaded = loadForm(s, TODAY);
    if (loaded) expect(() => buildPlan(loaded, TODAY)).not.toThrow();
  });
  it("survives blocked storage", () => {
    const blocked = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
    expect(loadForm(blocked, TODAY)).toBeNull();
    expect(saveForm(blocked, form())).toBe(false);
  });
});
