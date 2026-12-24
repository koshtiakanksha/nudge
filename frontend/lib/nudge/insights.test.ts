import { describe, expect, it } from "vitest";
import { addDays } from "../runway";
import { bought, stateWith, WED } from "./fixtures";
import { categoryUse, insights } from "./insights";

const text = (log: ReturnType<typeof bought>[], kind: string, more = {}) =>
  insights(stateWith({ log, ...more }), WED).filter((i) => i.kind === kind).map((i) => i.text);
const daily = (amount: (day: string) => number, days = 28) =>
  Array.from({ length: days }, (_, i) => addDays(WED, -i)).map((day, i) => bought(day, `item${i}`, amount(day)));

describe("insights", () => {
  it("waits for a week of purchases", () => {
    expect(insights(stateWith({ log: [bought(WED, "coffee", 5)] }), WED).map((i) => i.text)).toEqual([
      "Patterns show up here after a week of logging. So far: 1 purchase, $5.",
    ]);
  });
  it("don't treat money back as purchases", () => {
    const log = Array.from({ length: 6 }, (_, i) => bought(addDays(WED, -5 * i), "coffee", 5));
    const back = Array.from({ length: 4 }, (_, i) => bought(addDays(WED, -i), "venmo", -25));
    expect(text([...log, ...back], "repeat")).toEqual(text(log, "repeat"));
    expect(text([...log, ...back], "top")).toEqual(text(log, "top"));
  });
  it("adds up repeat purchases and the biggest category", () => {
    const log = Array.from({ length: 6 }, (_, i) => bought(addDays(WED, -5 * i), i % 2 ? "coffee" : "coffee run", 5));
    expect(text(log, "repeat")).toEqual(["Coffee: 6 times in 26 days, $30. That's about $421 a year."]);
    expect(text(log, "top")).toEqual(["Eating out was your biggest cost in the last 30 days: $30."]);
  });
  it("compares weekends with weekdays", () => {
    const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    expect(text(daily((d) => (isWeekend(d) ? 30 : 10)), "weekend")).toEqual(["You spend more on weekends: $30 a day, and $10 on weekdays."]);
    expect(text(daily(() => 10), "weekend")).toEqual([]);
  });
  it("notices spending after payday", () => {
    const log = daily((d) => (d >= "2027-01-01" && d <= "2027-01-03" ? 40 : 10));
    expect(text(log, "payday", { paydays: ["2027-01-01"] })).toEqual(["In the 3 days from payday you spend $40 a day. Your usual is $13."]);
    expect(text(log, "payday")).toEqual([]);
  });
  describe("charges that look monthly", () => {
    // Logged out of order, which shouldn't matter.
    const log = [bought("2026-12-31", "spotify", 6), bought("2026-12-01", "spotify", 6), ...daily(() => 10, 8)];
    const find = (more = {}) => insights(stateWith({ log, ...more }), WED).find((i) => i.kind === "monthly")?.offer;
    it("are offered as a category on the next date, keeping the 31st", () => {
      expect(find()).toMatchObject({ key: "spotify", category: { name: "Spotify", amount: 6, per: "month", type: "spending", next: "2027-01-31", dayOfMonth: 31 } });
    });
    it("aren't offered again after a no, or once they pay themselves", () => {
      expect(find({ dismissed: ["spotify"] })).toBeUndefined();
      expect(find({ bills: [{ ...stateWith().categories[0], name: "Spotify" }] })).toBeUndefined();
    });
  });
});

describe("categoryUse", () => {
  it("counts from Monday or the 1st, without planned items", () => {
    const log = [
      bought("2027-01-03", "old", 9), bought("2027-01-04", "new", 40), bought("2027-01-02", "socks", 12, "shop"),
      bought("2026-12-31", "boots", 50, "shop"), bought(WED, "Trip", 400, "other", "planned"),
    ];
    const used = Object.fromEntries(categoryUse(stateWith({ log }), WED).map((e) => [e.category.id, [e.used, e.over]]));
    expect(used).toMatchObject({ eat: [40, 5], shop: [12, 0], other: [0, 0] });
  });
});
