import { describe, expect, it } from "vitest";
import { balanceSeries, limitNote, missingInfo, ordinal, pickedDay, safeText, sparkline, tightestText } from "./home-view";
import { computeRunway } from "./runway";
import { buildPlan, emptyForm, incomeNote, type StudentForm } from "./student-plan";

const TODAY = "2027-01-11";
const form = (changes: Partial<StudentForm> = {}): StudentForm => ({
  ...emptyForm(TODAY), moneyNow: "500", weeklySpending: "140", rent: { amount: "300", day: 25 }, ...changes,
});
const inputs = {
  startDate: TODAY, endDate: "2027-02-07", moneyNow: 500, weeklySpending: 140,
  incomeEvents: [{ date: "2027-02-01", amount: 400 }], bills: [{ date: "2027-01-25", amount: 300 }],
};

describe("missingInfo", () => {
  it("asks for one thing at a time, in sentence order", () => {
    expect(missingInfo(emptyForm(TODAY))).toBe("Add how much you have to see your answer.");
    expect(missingInfo(form({ rent: { amount: " ", day: 1 } }))).toBe("Add your rent to see your answer.");
    expect(missingInfo(form({ weeklySpending: "" }))).toBe("Add your weekly spending to see your answer.");
  });
  it("accepts $0 rent, which is how \"I don't pay rent\" is stored", () => {
    expect(missingInfo(form({ rent: { amount: "0", day: 1 } }))).toBeNull();
  });
  it("needs a date for income with an amount, but not for a blank income", () => {
    const row = { id: "i", amount: "380", frequency: "biweekly" as const, nextDate: "" };
    expect(missingInfo(form({ incomes: [row] }))).toBe("Add the date you next get paid to see your answer.");
    expect(missingInfo(form({ incomes: [{ ...row, amount: "" }] }))).toBeNull();
    expect(missingInfo(form({ incomes: [{ ...row, nextDate: "2027-01-15" }] }))).toBeNull();
  });
});

describe("whole-dollar wording", () => {
  it("rounds safe-to-spend down", () => expect(safeText(134.61)).toBe("$134/week"));
  it("rounds money left down and shortfalls up", () => {
    expect(tightestText(1240.9, "2027-04-29")).toBe("$1,240 on April 29");
    expect(tightestText(0, "2027-04-29")).toBe("$0 on April 29");
    expect(tightestText(-109.2, "2027-05-13")).toBe("You'd be $110 short on May 13");
    expect(tightestText(-0.4, "2027-05-13")).toBe("You'd be $1 short on May 13");
  });
});

it.each([[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [11, "11th"], [12, "12th"], [13, "13th"], [21, "21st"], [31, "31st"]])(
  "ordinal %i", (day, text) => expect(ordinal(day)).toBe(text));

describe("sparkline", () => {
  it("has one balance per day and agrees with the runway result", () => {
    const series = balanceSeries(inputs);
    const result = computeRunway(inputs);
    expect(series).toHaveLength(28);
    expect(series[0]).toBe(480);
    expect(series[27]).toBe(result.endingBalance);
    expect(Math.min(...series)).toBe(result.lowestBalance);
  });
  it("marks the tightest day and keeps everything, including $0, in view", () => {
    const chart = sparkline([480, -220, 40]);
    expect(chart.low.x).toBe(50);
    expect(chart.low.y).toBe(100);
    expect(chart.zeroY).toBeCloseTo((480 / 700) * 100);
    expect(chart.points).toBe("0,0 50,100 100,62.86");
  });
  it("copes with one day and with all zeros", () => {
    expect(sparkline([90]).points).toBe("0,0 100,0");
    expect(sparkline([0, 0]).points).not.toMatch(/NaN/);
  });
});

describe("limitNote", () => {
  const base = { startDate: TODAY, endDate: "2027-05-15", moneyNow: 60, weeklySpending: 100, bills: [] };
  const pay = (date: string, amount: number) => ({ date, amount });

  it("explains a tight day before the next income", () => {
    const inputs = { ...base, incomeEvents: [pay("2027-01-29", 3000)] };
    expect(limitNote(inputs)).toBe("Limited by January 28. After your next income, you can spend more.");
  });
  it("names the income when earlier ones come first, so nobody overspends too soon", () => {
    const inputs = {
      ...base, incomeEvents: [pay("2027-01-15", 100), pay("2027-03-05", 3000)], bills: [pay("2027-02-01", 100)],
    };
    expect(limitNote(inputs)).toBe("Limited by March 4. After your income on March 5, you can spend more.");
  });
  it("is true: more really is affordable after that income", () => {
    const inputs = { ...base, incomeEvents: [pay("2027-01-29", 3000)] };
    const safe = computeRunway(inputs).safeToSpendPerWeek;
    const later = computeRunway({ ...inputs, startDate: "2027-01-29", moneyNow: 0 }).safeToSpendPerWeek;
    expect(later).toBeGreaterThan(safe);
  });
  it("respects the cushion", () => {
    const inputs = { ...base, moneyNow: 160, buffer: 100, incomeEvents: [pay("2027-01-29", 3000)] };
    expect(limitNote(inputs)).toMatch(/^Limited by January 28/);
  });
  it("stays quiet when the whole semester is the limit", () => {
    expect(limitNote({ ...base, moneyNow: 2000, incomeEvents: [] })).toBeNull();
    expect(limitNote({ ...base, moneyNow: 9000, incomeEvents: [pay("2027-01-29", 10)] })).toBeNull();
  });
  it("stays quiet when the tight day is in the last week", () => {
    expect(limitNote({ ...base, incomeEvents: [pay("2027-05-13", 3000)] })).toBeNull();
  });
  it("stays quiet when bills can't be covered even with no spending", () => {
    const inputs = { ...base, bills: [pay("2027-01-20", 500)], incomeEvents: [pay("2027-01-29", 3000)] };
    expect(limitNote(inputs)).toBeNull();
  });
});

describe("dates in the next calendar year", () => {
  const december = "2026-12-22";
  const inDecember = (nextDate: string, frequency: "once" | "biweekly" | "monthly") => ({
    ...emptyForm(december), moneyNow: "500", weeklySpending: "50", rent: { amount: "450", day: 1 },
    incomes: [{ id: "i", amount: "380", frequency, nextDate }],
  });
  const incomeDates = (form: StudentForm) => {
    const plan = buildPlan(form, december);
    if (!plan.ready) throw new Error("not ready");
    return plan.inputs.incomeEvents.map((e) => e.date);
  };

  it("counts January income picked in December", () => {
    for (const frequency of ["once", "biweekly", "monthly"] as const) {
      const form = inDecember("2027-01-08", frequency);
      expect(incomeDates(form)[0]).toBe("2027-01-08");
      expect(incomeNote(form.incomes[0], form, december)).toBeNull();
    }
  });
  it("shows the year only when the date isn't the next time that day comes round", () => {
    expect(pickedDay("2026-12-25", december)).toBe("December 25");
    expect(pickedDay("2027-01-08", december)).toBe("January 8");
    expect(pickedDay("2027-05-15", december)).toBe("May 15");
    expect(pickedDay(december, december)).toBe("December 22");
    expect(pickedDay("2026-01-08", december)).toBe("January 8, 2026"); // wrong year picked: make it obvious
    expect(pickedDay("2028-01-08", december)).toBe("January 8, 2028");
  });
});
