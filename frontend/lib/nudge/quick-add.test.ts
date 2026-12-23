import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { categoryFor, guessComingUp, learn, nameToLearn, parsePurchase, recognize, slips, usedBefore } from "./quick-add";
import type { Category } from "./state";
import { BUILT_IN, squash, STORE_COUNT } from "./stores";

describe("parsePurchase", () => {
  it.each([
    ["walmart 37", "walmart", 37, WED],
    ["coffee 5 yesterday", "coffee", 5, "2027-01-05"],
    ["Coffee at Starbucks $5.25", "coffee starbucks", 5.25, WED],
    ["fries 4", "fries", 4, WED],
    ["sunglasses 20", "sunglasses", 20, WED],
    ["monster 3", "monster", 3, WED],
    ["7-eleven 12", "7-eleven", 12, WED],
    ["rent 1,200", "rent", 1200, WED],
    ["2 coffees 9", "2 coffees", 9, WED],
    ["$9 2 coffees", "2 coffees", 9, WED],
    ["walmart37", "walmart", 37, WED],
    ["pizza 12 on fri", "pizza", 12, "2027-01-01"],
    ["friday pizza 12", "pizza", 12, "2027-01-01"],
    ["sun hat 12", "sun hat", 12, WED],
    ["lunch 8 wednesday", "lunch", 8, WED],
    ["coffee 5 dec 20", "coffee", 5, "2026-12-20"],
    ["12", "purchase", 12, WED],
  ])("reads %s", (input, text, amount, date) => {
    expect(parsePurchase(input, WED)).toEqual({ text, amount, date });
  });
  it.each([
    ["+25 venmo from priya", "venmo from priya", 25, WED],
    ["refund 40", "refund", 40, WED],
    ["+$12.50 walmart yesterday", "walmart", 12.5, "2027-01-05"],
    ["+ 25 venmo", "venmo", 25, WED],
    ["venmo +25 for 2 pizzas", "venmo 2 pizzas", 25, WED],
    ["amazon refund $18 dec 20", "amazon refund", 18, "2026-12-20"],
    ["priya paid me back 15", "priya paid me back", 15, WED],
    ["+25", "money in", 25, WED],
  ])("reads %s as money in", (input, text, amount, date) => {
    expect(parsePurchase(input, WED)).toEqual({ text, amount: -amount, date });
  });
  it.each(["", "coffee", "coffee 0", "+0", "refund", "7-eleven"])("asks for an amount in %j", (input) => {
    expect(parsePurchase(input, WED)).toEqual({ error: 'Add an amount, like "walmart 37"' });
  });
  it("won't log a future date as last year", () => {
    expect(parsePurchase("gift 30 jan 25", WED)).toEqual({ error: "Use a date from the last 60 days" });
  });
});

describe("built-in stores", () => {
  const state = stateWith();
  it("covers about 200, each listed once", () => {
    expect(STORE_COUNT).toBeGreaterThanOrEqual(200);
    const spellings = Array.from(BUILT_IN.values()).length;
    expect(spellings).toBeGreaterThanOrEqual(STORE_COUNT);
    for (const { name } of Array.from(BUILT_IN.values())) expect(BUILT_IN.get(squash(name))!.name).toBe(name); // no store in two lists
  });
  it.each([
    ["walmart", "groc"], ["trader joe's", "groc"], ["wholefoods", "groc"], ["amazon fresh", "groc"], ["chick-fil-a", "eat"], ["chick fil a", "eat"], ["uber eats", "eat"],
    ["7-eleven", "eat"], ["netflix", "fun"], ["movie", "fun"], ["amazon", "shop"], ["h&m", "shop"], ["best buy cable", "shop"], ["big target run", "shop"],
  ])("puts %s in the right category", (text, category) => {
    expect(categoryFor(state, text)).toBe(category);
  });
  it("reads names with a filler word in them, as typed", () => {
    for (const text of ["in n out 12", "jack in the box 9"]) {
      const purchase = parsePurchase(text, WED);
      expect("text" in purchase && categoryFor(state, purchase.text)).toBe("eat");
    }
  });
  it("goes by category names, so renamed and added ones work", () => {
    const own = (name: string, id: string): Category => ({ id, name, amount: 50, per: "week", type: "spending" });
    const other = stateWith({ categories: [own("Food", "f"), own("Gas & car", "g"), own("Other", "other")] });
    expect(["walmart", "chipotle", "shell", "target"].map((text) => categoryFor(other, text))).toEqual(["f", "f", "g", null]);
  });
  it("asks when no category fits, but knows the store", () => {
    expect(recognize(state, "uber home")).toEqual({ name: "uber", category: null, typo: false });
  });
});

describe("typos", () => {
  const state = stateWith({ learned: { boots: "shop", climbing: "fun" } });
  it.each([["walmrt", "walmart"], ["wallmart", "walmart"], ["traget", "target"], ["starbuks", "starbucks"], ["chipolte", "chipotle"], ["mcdonlds", "mcdonalds"], ["cofee", "coffee"], ["climbng", "climbing"]])(
    "reads %s as %s", (typed, name) => {
      expect(recognize(state, typed)).toMatchObject({ name, typo: true });
    });
  it("doesn't guess at short words or ones that start differently", () => {
    for (const text of ["books", "market", "shelf", "apples", "grant", "vanguard"]) expect(recognize(state, text)).toBeNull();
  });
  it("counts wrong, missing, extra and swapped letters", () => {
    expect([slips("walmart", "walmart"), slips("walmrt", "walmart"), slips("wallmart", "walmart"), slips("wslmart", "walmart"), slips("wlamart", "walmart"), slips("abc", "xyz")]).toEqual([0, 1, 1, 1, 1, 3]);
  });
});

describe("what the user taught it", () => {
  const state = stateWith({ learned: { walmart: "shop", trader: "fun", uber: "other", old: "removed", "7-eleven": "groc" } });
  it("wins over the built-in list, for typos too", () => {
    expect(["walmart", "walmrt", "walmart coffee", "trader joes", "7 eleven"].map((text) => categoryFor(state, text))).toEqual(["shop", "shop", "shop", "fun", "groc"]);
  });
  it("covers a store's other spellings", () => {
    expect(categoryFor(stateWith({ learned: { mcdonalds: "fun" } }), "mcd")).toBe("fun");
  });
  it("doesn't spread to a different store that starts the same", () => {
    expect([categoryFor(state, "uber"), categoryFor(state, "uber eats")]).toEqual(["other", "eat"]);
  });
  it("asks when it doesn't know", () => {
    for (const text of ["boots", "constructor", "old"]) expect(categoryFor(state, text)).toBeNull();
  });
  it("is kept under the store's name, or the first real word", () => {
    expect(["big walmart run", "walmrt", "uber eats", "boots sale", "2 kites", "purchase"].map((text) => nameToLearn(state, text))).toEqual(["walmart", "walmart", "uber eats", "boots", "kites", null]);
  });
  it("replaces other spellings", () => {
    expect(learn({ hyvee: "groc", "hy-vee": "groc", boots: "shop" }, "hy-vee", "eat")).toEqual({ boots: "shop", "hy-vee": "eat" });
  });
});

describe("usedBefore", () => {
  const log = [bought(WED, "walmart", 60, "shop"), bought(WED, "walmart run", 30, "groc"), bought(WED, "walmrt", 20, "groc"), bought(WED, "target", 9, "shop")];
  it("lists a store's categories, the usual one first", () => {
    expect(usedBefore(stateWith({ log }), "walmart socks")).toEqual(["groc", "shop"]);
    expect(usedBefore(stateWith({ log }), "target")).toEqual(["shop"]);
  });
  it("leaves out money back and removed categories", () => {
    expect(usedBefore(stateWith({ log: [...log, bought(WED, "target", -9, "fun"), bought(WED, "target", 5, "gone")] }), "target")).toEqual(["shop"]);
  });
  it("has nothing for a bare amount", () => {
    expect(usedBefore(stateWith({ log: [bought(WED, "purchase", 5, "eat"), bought(WED, "purchase", 5, "fun")] }), "purchase")).toEqual([]);
  });
});

describe("guessComingUp", () => {
  it.each([
    ["concert 90 in March", "Concert", 90, "2027-03-15", "out"],
    ["concert 90 on march 20", "Concert", 90, "2027-03-20", "out"],
    ["got 300 refund in Feb", "Got refund", 300, "2027-02-15", "in"],
    ["get concert tickets 90", "Get concert tickets", 90, null, "out"],
    ["market 40", "Market", 40, null, "out"],
    ["trip in march", "Trip", null, "2027-03-15", "out"],
  ])("reads %s", (input, name, amount, date, direction) => {
    expect(guessComingUp(input, WED)).toEqual({ name, amount, date, direction });
  });
  it("keeps this month in this year, even late in the month", () => {
    expect(guessComingUp("gifts 50 in december", "2026-12-22").date).toBe("2026-12-31");
    expect(guessComingUp("gifts 50 in november", "2026-12-22").date).toBe("2027-11-15");
  });
});
