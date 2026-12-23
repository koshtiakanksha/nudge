import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { actualPerWeek, envelopesPerWeek, forecast, usualPerWeek } from "./forecast";

describe("usual spending", () => {
  it("uses envelopes alone until there are two weeks of history", () => {
    const state = stateWith({ log: [bought("2027-01-01", "coffee", 5)] });
    expect(envelopesPerWeek(state)).toBe(153.85); // 60 + 35 + 25 + 20, and 60 a month
    expect(actualPerWeek(state, WED)).toBeNull();
    expect(usualPerWeek(state, WED)).toBe(153.85);
  });
  it("then meets the real pace halfway, leaving out goals", () => {
    const log = [bought("2026-12-24", "shoes", 100), bought(WED, "food", 100), bought(WED, "Trip", 400, "other", "planned")];
    const state = stateWith({ log });
    expect(actualPerWeek(state, WED)).toBe(100); // $200 over 14 days
    expect(usualPerWeek(state, WED)).toBeCloseTo(126.925, 6);
  });
});

describe("forecast", () => {
  const f = forecast(stateWith(), WED)!;
  it("draws a line that agrees with the runway numbers", () => {
    expect(f.line).toHaveLength(130);
    expect(f.line[129]).toBe(f.runway.endingBalance);
    expect(Math.min(...f.line)).toBe(f.runway.lowestBalance);
  });
  it("keeps the line near the middle of the range", () => {
    f.line.forEach((value, i) => {
      if (i < 14) return; // too few surprises yet for a meaningful middle
      const share = (value - f.low[i]) / (f.high[i] - f.low[i]);
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.75);
    });
  });
  it("gives the same answer every time", () => {
    expect(forecast(stateWith(), WED)).toEqual(f);
  });
  it("is sure at both extremes and unsure between them", () => {
    const sure = (balance: number) => forecast(stateWith({ balance }), WED)!.sure;
    expect(sure(20000)).toBe(100);
    expect(sure(0)).toBe(0);
    expect(sure(1300)).toBeGreaterThan(0);
    expect(sure(1300)).toBeLessThan(100);
  });
  it("handles a one-day plan and one that has ended", () => {
    expect(forecast(stateWith({ end: WED }), WED)!.line).toHaveLength(1);
    expect(forecast(stateWith({ end: "2027-01-05" }), WED)).toBeNull();
  });
});
