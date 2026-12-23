import { describe, expect, it } from "vitest";
import { stateWith, WED } from "./fixtures";
import { envelopeFor, guessComingUp, parsePurchase, wordToCorrect, wordToLearn } from "./quick-add";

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

describe("learned words", () => {
  const state = stateWith({ learned: { walmart: "groc", "mcdonalds": "eat", old: "removed" } });
  it("finds the envelope from any word", () => {
    expect(envelopeFor(state, "big walmart run")).toBe("groc");
    expect(envelopeFor(state, "mcdonald's")).toBe("eat");
  });
  it("asks when it doesn't know", () => {
    for (const text of ["boots", "constructor", "old"]) expect(envelopeFor(state, text)).toBeNull();
  });
  it("corrects the word that chose the envelope", () => {
    expect(wordToCorrect(state, "big walmart run")).toBe("walmart");
    expect(wordToCorrect(state, "boots sale")).toBe("boots");
  });
  it("remembers the first word, but not an unnamed purchase", () => {
    expect(wordToLearn("target socks")).toBe("target");
    expect(wordToLearn("purchase")).toBeNull();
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
