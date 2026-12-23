import { describe, expect, it } from "vitest";
import { addPlan, answerPlanned, deleteLogItem, editLogItem, logIncome, logPurchase, matchBank, removeEnvelope } from "./actions";
import { bought, stateWith, WED } from "./fixtures";
import { envelopeFor } from "./quick-add";
import { envelopeUse } from "./insights";
import { replanWeek, thisWeek } from "./week";
import { envelopeWeek } from "./week-view";

const coffee = { text: "coffee", amount: 5.1, date: WED };

describe("purchases", () => {
  it("come off the balance, and deleting puts it back", () => {
    const after = logPurchase(stateWith(), coffee, "eat");
    expect(after.balance).toBe(2994.9);
    const undone = deleteLogItem(after, after.log[0].id, WED);
    expect(undone.balance).toBe(3000);
    expect(undone.log).toEqual([]);
  });
  it("from before setup don't, because the starting balance already included them", () => {
    const after = logPurchase(stateWith({ startedOn: WED }), { ...coffee, date: "2027-01-05" }, "eat");
    expect(after.balance).toBe(3000);
    expect(deleteLogItem(after, after.log[0].id, WED).balance).toBe(3000);
  });
  it("teach a word its envelope", () => {
    expect(logPurchase(stateWith(), coffee, "fun", "boots").learned.boots).toBe("fun");
  });
  it("don't change the state passed in", () => {
    const state = stateWith();
    logPurchase(state, coffee, "eat");
    expect(state).toEqual(stateWith());
  });
});

describe("money in", () => {
  const back = { text: "venmo from priya", amount: -25, date: WED };
  const start = replanWeek(stateWith({ log: [bought(WED, "dinner", 30)] }), WED);
  it("goes back in the envelope, and back to both numbers", () => {
    const after = logPurchase(start, back, "eat");
    expect(after.balance).toBe(start.balance + 25);
    expect(envelopeWeek(after, WED).left).toBe(envelopeWeek(start, WED).left + 25);
    expect(thisWeek(after, WED)).toMatchObject({ planned: thisWeek(start, WED).planned, left: thisWeek(start, WED).left + 25 });
    expect(envelopeUse(after, WED).find((e) => e.envelope.id === "eat")!.used).toBe(5);
    expect(deleteLogItem(after, after.log[1].id, WED)).toEqual(start);
  });
  it("that's extra leaves the envelopes alone and is spread over the plan", () => {
    const after = logIncome(start, { ...back, amount: -500 }, WED);
    expect(after.balance).toBe(start.balance + 500);
    expect(envelopeWeek(after, WED)).toEqual(envelopeWeek(start, WED));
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
  it("changes one item's envelope, and what its word goes to", () => {
    const after = edit({ envelope: "fun" });
    expect(after.log.map((l) => l.envelope)).toEqual(["fun", "eat"]);
    expect(envelopeFor(after, "coffee")).toBe("fun");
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
    expect(edit({ envelope: "groc" }, matched)).toMatchObject({ learned: matched.learned, log: [{ envelope: "groc" }] });
    const refund = logPurchase(stateWith(), { text: "coffee refund", amount: -5, date: WED }, "eat");
    expect(edit({ envelope: "fun", amount: -8 }, refund)).toMatchObject({ learned: refund.learned, balance: 3008 });
  });
  it("changes extra money without giving it an envelope", () => {
    const paid = logIncome(state, { text: "grant", amount: -100, date: WED }, WED);
    const after = edit({ amount: -500, envelope: "fun" }, paid, paid.log[2]);
    expect(after).toMatchObject({ balance: 3500, learned: state.learned });
    expect(after.log[2]).toMatchObject({ envelope: "other", kind: "income" });
    expect(thisWeek(after, WED).planned).toBeGreaterThan(thisWeek(paid, WED).planned);
  });
});

describe("matchBank", () => {
  it("logs what's missing under Other", () => {
    const { state } = matchBank(stateWith(), 2970, WED);
    expect(state).toMatchObject({ balance: 2970, lastMatch: WED });
    expect(state.log[0]).toMatchObject({ amount: 30, envelope: "other", kind: "match" });
  });
  it("only updates the balance when there's extra, or cents of difference", () => {
    for (const bank of [3050, 2999.6]) {
      const { state } = matchBank(stateWith(), bank, WED);
      expect(state.balance).toBe(bank);
      expect(state.log).toEqual([]);
    }
  });
});

describe("removeEnvelope", () => {
  it("moves purchases and learned words to Other", () => {
    const state = removeEnvelope(stateWith({ log: [bought(WED, "coffee", 5)] }), "eat");
    expect(state.log[0].envelope).toBe("other");
    expect(state.learned.coffee).toBe("other");
  });
  it("won't remove Other", () => {
    const state = stateWith();
    expect(removeEnvelope(state, "other")).toBe(state);
  });
});

describe("Did this happen?", () => {
  const trip = { id: "t", name: "Trip", amount: 400, direction: "out" as const, date: WED };
  const state = addPlan(stateWith(), trip, WED);
  it("yes takes the money without it counting as everyday spending", () => {
    const after = answerPlanned(state, "plans", "t", true, WED);
    expect(after).toMatchObject({ balance: 2600, plans: [] });
    expect(thisWeek(after, WED)).toMatchObject({ spent: 0, planned: thisWeek(state, WED).planned });
    expect(deleteLogItem(after, after.log[0].id, WED).balance).toBe(3000);
  });
  it("no frees the money", () => {
    const after = answerPlanned(state, "plans", "t", false, WED);
    expect(after.balance).toBe(3000);
    expect(thisWeek(after, WED).planned).toBeGreaterThan(thisWeek(state, WED).planned);
  });
  it("yes adds money that came in", () => {
    const refund = addPlan(stateWith(), { ...trip, direction: "in" }, WED);
    expect(answerPlanned(refund, "plans", "t", true, WED).balance).toBe(3400);
  });
});
