/** What each screen shows for a given state. The maths is tested in lib/nudge. */
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bought, stateWith, WED, spending } from "@/lib/nudge/fixtures";
import { blankState, type NudgeState } from "@/lib/nudge/state";
import { makeBill } from "@/lib/nudge/schedule";
import { AddScreen, type Draft } from "./add-screen";
import { Arrived } from "./address";
import { EditEntry } from "./edit-entry";
import { GoalForm } from "./goals";
import { InsightsScreen } from "./insights-screen";
import { Lasting } from "./lasting";
import { MonthScreen } from "./month-screen";
import { Recap } from "./recap";
import { RepeatForm } from "./repeats";
import { SettingsScreen } from "./settings-screen";
import { TypedMonthForm } from "./typed-month";

const nothing = () => {};
const props = { today: WED, update: nothing, say: nothing };
const textOf = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const INVEST = { id: "inv", name: "Index fund", amount: 0, per: "month" as const, type: "investing" as const };
const RENT = { ...makeBill("r", "Rent", 500, "month", "2027-02-01"), into: "home" };
const now = (changes: Parameters<typeof stateWith>[0] = {}) => {
  const state = stateWith({ bills: [RENT, { ...INVEST }, { ...INVEST, id: "home", name: "Housing", type: "spending" }], budget: null, investGoals: [], lastBackup: "2027-01-05", ...changes });
  // Nobody has limits unless a test gives them some.
  return changes.categories ? state : { ...state, categories: state.categories.map((c) => (c.type === "spending" && !c.next ? { ...c, amount: 0 } : c)) };
};
const limits = () => stateWith({ bills: [RENT, { ...INVEST, id: "home", name: "Housing", type: "spending" }] }).categories;
const pay = (amount: number, date = WED) => ({ ...bought(date, "Pay", -amount, "other", "income"), source: "pay" });
const monthHtml = (changes: Partial<NudgeState> = {}, month = "2027-01") => renderToStaticMarkup(<MonthScreen {...props} state={now(changes)} month={month} setMonth={nothing} onAdd={nothing} whole={false} setWhole={nothing} />);
const month = (changes: Partial<NudgeState> = {}, name?: string) => textOf(monthHtml(changes, name));
const settings = (changes: Parameters<typeof stateWith>[0] = {}) => renderToStaticMarkup(<SettingsScreen {...props} state={now(changes)} canSave replace={nothing} />);
const add = (draft: Draft | null = null, changes: Partial<NudgeState> = {}) => renderToStaticMarkup(<AddScreen {...props} state={now(changes)} draft={draft} onSaved={nothing} />);

describe("This month", () => {
  it("leads with the bank, then In, Out, Invested and what's left over", () => {
    const html = monthHtml({ balance: 2800, log: [pay(1000), bought(WED, "walmart", 600, "groc"), bought(WED, "vanguard", 100, "inv", "saving")] });
    expect(textOf(html)).toMatch(/January 2027 › In your bank: \$2,800 This month: In \$1,000 · Out \$600 · Invested \$100 \$300 left over Add whole month Today/);
    expect(html).toMatch(/text-moss">\$300 left over/);
  });
  it("says how much is short in amber, never a negative amount", () => {
    const html = monthHtml({ log: [pay(100), bought(WED, "shoes", 150)] });
    expect(html).toMatch(/text-amber">\$50 short this month/);
    expect(textOf(html)).not.toMatch(/-\$|kept/);
  });
  it("counts what's owed on a card as still in the bank, and says so", () => {
    expect(month({ balance: 2800, cardOwed: 200 })).toContain("In your bank: $3,000 You owe $200 of it on your card.");
  });
  it("says so when it's empty or there's no income", () => {
    expect(month()).toContain("In $0 · Out $0 · Invested $0 Nothing here yet. Tap Add to start.");
    expect(month({ log: [bought(WED, "tacos", 9)] })).toContain("$9 short this month No income added for this month yet.");
    expect(month({ history: [{ month: "2026-11", totals: { groc: 300 } }] }, "2026-11")).toContain("November: Out $300 · Invested $0 Add what came in to see what was left over.");
  });
  it("shows the budget and goal only if they're set", () => {
    expect(month({ budget: 900, investGoals: [{ from: "2027-01", amount: 100 }] })).toContain("Budget $0 of $900 Invest goal $0 of $100");
    expect(month()).not.toMatch(/Budget|goal/);
  });
  it("shows what's waiting to be invested, only when something was skipped, and only now", () => {
    const investGoals = [{ from: "2026-12", amount: 100 }];
    expect(month({ investGoals })).toContain("Waiting to invest $100 Skipped earlier, so it's set aside");
    expect(month({ investGoals: [{ from: "2027-01", amount: 100 }] })).not.toContain("Waiting to invest");
    expect(month({ investGoals, log: [bought("2026-12-03", "x", 1)] }, "2026-12")).not.toContain("Waiting to invest");
  });
  it("lists every entry by day, each one a button that opens it", () => {
    const html = monthHtml({ log: [bought("2027-01-05", "coffee", 5), bought(WED, "Rent", 500, "home", "bill")] });
    expect(textOf(html)).toContain("Today Rent Housing · Added by itself $500 Edit Yesterday Coffee Eating out $5 Edit 1 day logged in a row");
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
  });
  it("keeps typed months, with a way to change or delete them", () => {
    const history = [{ month: "2026-11", totals: { groc: 300 }, income: { pay: 800 } }];
    const text = month({ history }, "2026-11");
    expect(text).toContain("November: In $800 · Out $300 · Invested $0 $500 left over Add to November Edit whole month");
    expect(text).not.toContain("In your bank");
    expect(text).toContain("Totals you typed Pay +$800 Edit Groceries $300 Edit See November's recap Delete everything in November");
    const form = renderToStaticMarkup(<TypedMonthForm {...props} state={now({ history })} month="2026-11" setMonth={nothing} onDirty={nothing} close={nothing} />);
    expect(form).toContain('value="300"');
    expect(form).toContain('value="800"');
  });
  it("asks about a goal whose day has come, and for a backup when it's due", () => {
    expect(month({ goals: [{ id: "g", name: "Trip", amount: 300, date: WED }] })).toContain("Did this happen? Trip, $300, Jan 6.");
    expect(month({ lastBackup: "2026-12-29" })).toContain("Time for a backup Your last one was Dec 29.");
    expect(month()).not.toContain("Time for a backup");
  });
  it("shows the recap on the 1st", () => {
    const state = now({ log: [bought("2026-12-30", "older", 4)] });
    const on = (today: string) => textOf(renderToStaticMarkup(<MonthScreen {...props} today={today} state={state} month={today.slice(0, 7)} setMonth={nothing} onAdd={nothing} whole={false} setWhole={nothing} />));
    expect(on("2027-01-01")).toContain("In December you spent $4");
    expect(on("2027-01-01")).toContain("Close recap");
    expect(on("2027-01-09")).not.toContain("Close recap");
    expect(renderToStaticMarkup(<Recap state={state} month="2026-12" onClose={nothing} />).match(/aria-label="Card \d of 3"/g)).toHaveLength(3);
  });
});

describe("older months", () => {
  const back = (html: string) => html.match(/<button[^>]*aria-label="Earlier"[^>]*>/)![0];
  const form = (changes: Partial<NudgeState>, first: string) => renderToStaticMarkup(<TypedMonthForm {...props} state={now(changes)} month={first} setMonth={nothing} onDirty={nothing} close={nothing} />);
  it("can be reached when they're empty, back to 2000", () => {
    expect(back(monthHtml())).not.toContain('disabled=""');
    expect(back(monthHtml({}, "2019-05"))).not.toContain('disabled=""');
    expect(back(monthHtml({}, "2000-01"))).toContain('disabled=""');
  });
  it("offer to add an entry or a whole month, as this month does", () => {
    expect(month({}, "2026-11")).toContain("Nothing here yet. Add to November Add whole month");
    expect(month({ log: [bought("2026-11-05", "tacos", 9)] }, "2026-11")).toContain("Add whole month");
    expect(month()).toContain("Add whole month");
    expect(month({ history: [{ month: "2027-01", totals: { groc: 5 } }] })).toContain("Edit whole month");
  });
  it("start Add on a day in that month", () => {
    expect(add({ date: "2026-11-30" })).toContain('value="2026-11-30"');
    expect(textOf(add({ date: "2026-11-30" }))).toContain("your balance stays the same");
  });
  it("can be typed as one total each, for income, spending and invested", () => {
    const html = form({}, "2026-11");
    expect(textOf(html)).toMatch(/Month .* In Pay Other income Spending Housing Groceries .* Invested Index fund Save Cancel $/);
    expect(html).toContain('<option value="2026-11" selected="">November 2026</option>');
    expect(form({}, "2019-05")).toContain('<option value="2019-05" selected="">May 2019</option>');
    expect(textOf(form({ bills: [] } as Partial<NudgeState>, "2026-11"))).toContain("Invested Investments"); // even without a category for it
  });
  it("say what they're added to", () => {
    const html = form({ log: [bought("2026-11-05", "tacos", 9)] }, "2026-11");
    expect(html).not.toContain('value="9"');
    expect(textOf(html)).toContain("These are added to the entry you have in November: In $0 · Out $9 · Invested $0. It's from before you started, so your bank balance stays the same.");
  });
  it("ask about the bank only in the month setup was in", () => {
    const ask = "Does your bank balance already include these?";
    expect(textOf(form({}, "2027-01"))).toContain(ask);
    expect(textOf(form({}, "2026-11"))).not.toContain(ask);
    expect(textOf(form({ startedOn: "2027-01-01" }, "2027-01"))).toContain("Your bank balance changes with them.");
    expect(textOf(form({ startedOn: "2027-01-01" }, "2027-01"))).not.toContain(ask);
  });
  it("open in place of the month's entries", () => {
    const totals = renderToStaticMarkup(<MonthScreen {...props} state={now()} month="2026-11" setMonth={nothing} onAdd={nothing} whole setWhole={nothing} />);
    expect(textOf(totals)).toContain("bank balance stays the same. In Pay");
  });
  it("show an entry added later once, not among the typed totals", () => {
    const history = [{ month: "2025-12", totals: { groc: 50 } }];
    const text = month({ history, log: [{ ...bought("2025-12-31", "gift", 25, "other"), historyOnly: true }] }, "2025-12");
    expect(text).toContain("Out $75");
    expect(text).toContain("Totals you typed Groceries $50 Edit Wednesday, Dec 31 Gift Other $25 Edit");
  });
  it("can be deleted where they're edited", () => {
    expect(textOf(form({ history: [{ month: "2026-11", totals: { groc: 5 } }] }, "2026-11"))).toContain("Save Cancel Delete totals");
    expect(textOf(form({}, "2026-11"))).not.toContain("Delete");
  });
});

describe("Add", () => {
  it("asks for an amount, store, category, date and repeat", () => {
    const text = textOf(add());
    expect(text).toMatch(/Spent In Invest \$ Store Category Housing Groceries Eating out Fun Shopping Other New category Date Repeat Never Weekly Every 2 weeks Monthly Save/);
    expect(add()).toContain(`value="${WED}"`);
  });
  it("starts on Invest with the amount that's waiting", () => {
    const html = add({ segment: "invest", amount: 70 });
    expect(html).toContain('value="70"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>Invest</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Index fund</);
  });
});

describe("Insights", () => {
  const log = [pay(1000), bought(WED, "walmart", 60, "groc"), bought(WED, "tacos", 20), bought("2026-12-02", "walmart", 80, "groc"), pay(500, "2026-12-01")];
  const show = (startIn: "month" | "year", changes: Partial<NudgeState> = {}, month = "2027-01") =>
    renderToStaticMarkup(<InsightsScreen {...props} state={now({ log, budget: 900, ...changes })} month={month} setMonth={nothing} onEntries={nothing} startIn={startIn} />);
  it("goes from the cards to the notes, in order", () => {
    const text = textOf(show("month"));
    const order = ["Will my money last? Money left: $3,000 in your bank today You'll make it to May 15 with $", "Month Year ‹ January 2027 ›", "Left over $920", "Spent $80", "Where it went", "Top places", "When you spend", "Worth knowing"];
    const found = order.map((words) => text.indexOf(words));
    expect(found).not.toContain(-1);
    expect(found).toEqual([...found].sort((x, y) => x - y));
  });
  it("shows changes in green when down and amber when up", () => {
    const text = textOf(show("month"));
    expect(text).toContain("Left over $920 $500 more than by Dec 6");
    expect(text).toContain("Groceries $60 -$20 Eating out $20 new Changes are against what you'd spent by Dec 6.");
    expect(show("month")).toMatch(/text-moss">-\$20/);
    expect(show("month", { log: [...log, bought(WED, "aldi", 60, "groc")] })).toMatch(/text-amber">\+\$40/);
  });
  it("has a donut slice for each part and the total in the middle", () => {
    const html = show("month");
    expect(html.match(/<circle/g)).toHaveLength(2);
    expect(textOf(html)).toMatch(/\$80 spent Groceries/);
  });
  it("has a square for each day so far, and none for days to come", () => {
    const html = show("month");
    expect(html.match(/aria-label="\w{3}, Jan \d+: \$\d+"/g)).toHaveLength(6);
    expect(html).toContain('aria-label="Wed, Jan 6: $80"');
  });
  it("shows a year with bars only for months that have something", () => {
    const html = show("year", { log: [...log, bought("2026-10-05", "aldi", 10, "groc")] }, "2026-12");
    expect(html.match(/aria-label="\w+ 2026, /g)).toHaveLength(2);
    expect(html).toContain('aria-label="December 2026, $500 in, $80 spent"');
    expect(textOf(html)).toContain("Month Year ‹ 2026 ›");
    expect(textOf(html)).toContain("$90 spent Groceries $90");
    expect(html).toContain('aria-label="Mondays in October: $3 on average"');
  });
  it("leaves out every part that has nothing to show", () => {
    const text = textOf(show("month", {}, "2026-11"));
    expect(text).toMatch(/^ Will my money last\? .* Nothing added for November 2026\. $/);
    expect(text).not.toMatch(/Where it went|Top places|When you spend|Investing|Worth knowing|yet/);
    const typed = textOf(show("month", { history: [{ month: "2026-11", totals: { groc: 300 }, income: { pay: 800 } }] }, "2026-11"));
    expect(typed).toContain("Left over $500");
    expect(typed).not.toMatch(/Top places|When you spend|Investing/);
    expect(textOf(show("month", { log: [bought(WED, "tacos", 9)], budget: null }))).not.toMatch(/Investing|pattern|stands out|yet/);
    expect(textOf(show("month", { investGoals: [{ from: "2027-01", amount: 100 }] }))).toContain("Investing In 2027 $0 of $1,200");
  });
  it("answers first whether money lasts, with both paces when it doesn't", () => {
    const show = (changes: Partial<NudgeState>) => renderToStaticMarkup(<Lasting state={stateWith({ bills: [], incomes: [], budget: null, investGoals: [], end: "2027-03-16", balance: 700, log: spending(20), ...changes })} today={WED} />);
    const short = show({ cardOwed: 40 });
    expect(textOf(short)).toMatch(/^ Will my money last\? Money left: \$740 in your bank today At this pace, you run short on Feb 10 /);
    expect(textOf(short)).toContain("To make it to Mar 16: spend $70 less a week $140 a week now → $70 a week Groceries $70 less");
    expect(textOf(short)).toContain("Uses your average of $140 a week, plus your income and repeats. Also taken off: the $40 you owe on your card.");
    expect(short).toMatch(/text-amber">At this pace/);
    expect(short.match(/<polyline/g)).toHaveLength(2);
    expect(short).toContain("stroke-dasharray");
    expect(short).toContain("rounded-full bg-amber"); // the dot at $0
    const fine = show({ balance: 2000 });
    expect(fine).toMatch(/text-moss">You&#x27;ll make it to Mar 16 with \$600 left</);
    expect(fine.match(/<polyline/g)).toHaveLength(1);
    expect(fine).not.toMatch(/less a week|bg-amber|--amber/);
    expect(textOf(show({ balance: -100 }))).toContain("Spending less isn't enough to make it to Mar 16. Even with only your fixed costs you'd be $100 short, so it takes more income.");
    expect(textOf(show({ log: [], categories: [] }))).toContain("Once you have two weeks of purchases, or a spending limit, this says whether it lasts until Mar 16.");
    expect(textOf(show({ end: "2027-01-01" }))).toContain("Your end date, Jan 1, has passed.");
    for (const html of [short, fine]) expect(textOf(html)).not.toMatch(/%/);
  });
  it("has no percentages anywhere", () => {
    for (const html of [show("month"), show("year"), monthHtml({ log })]) expect(textOf(html)).not.toMatch(/%|savings rate/i);
    expect(textOf(renderToStaticMarkup(<Recap state={now({ log })} month="2026-12" onClose={nothing} />))).not.toContain("%");
  });
});

describe("Budgets", () => {
  it("have a bar each, bills after them, and the month's total", () => {
    const log = [bought(WED, "walmart", 42, "groc"), bought(WED, "tacos", 41), bought("2027-01-01", "Rent", 500, "home", "bill")];
    const text = month({ categories: limits(), budget: 900, log });
    expect(text).toContain("Budgets Groceries $42 of $60 / week $18 left · resets Monday Eating out $41 of $35 / week $6 over this week");
    expect(text).toContain("Shopping $0 of $60 / month $60 left · resets Feb 1");
    expect(text).toContain("Rent $500 / month Paid Jan 1 All budgets this month: $583 of $1,166.67");
    expect(text).not.toContain("of $900");
  });
  it("are green under, amber over and gray once paid", () => {
    const html = monthHtml({ categories: limits(), log: [bought(WED, "tacos", 41), bought("2027-01-01", "Rent", 500, "home", "bill")] });
    const bars = html.slice(html.indexOf('aria-label="Budgets"')).match(/bg-(moss|amber|slate\/50)(?=")/g);
    expect(bars).toEqual(["bg-moss", "bg-amber", "bg-moss", "bg-moss", "bg-moss", "bg-slate/50"]);
  });
  it("are only on this month, and only with a limit", () => {
    expect(month()).not.toContain("Budgets");
    expect(month({ categories: limits() }, "2026-12")).not.toContain("Budgets");
  });
  it("are set in Settings, with the monthly total at the bottom", () => {
    const html = settings({ categories: limits() });
    for (const words of ['aria-label="Limit for Groceries"', 'value="60"', 'value="35"', 'placeholder="No limit"']) expect(html).toContain(words);
    expect(html).toMatch(/<select aria-label="How often for Groceries"[^>]*><option value="week" selected="">Weekly<\/option><option value="biweekly">Every 2 weeks<\/option><option value="month">Monthly</);
    expect(textOf(html)).toContain("Not counting Rent, $500 a month, which adds itself.");
    expect(textOf(html)).toContain("Total limits per month: $666.67");
    expect(html).not.toContain("One limit for the whole month");
  });
});

describe("Settings", () => {
  it("has the optional budget and goal, and everything that was in Setup", () => {
    const html = settings({ budget: 900, investGoals: [{ from: "2026-12", amount: 100 }], balance: 2800, cardOwed: 200, learned: { walmart: "groc" } });
    for (const value of ["900", "100", "3000", "200", "2027-05-15"]) expect(html).toContain(`value="${value}"`);
    for (const words of ["Let go of the $100 waiting", "Match your bank", "Card owed now", "Rent Monthly, next Feb 1 $500", "Remembered stores", "Export", "Import", "Start over"]) expect(textOf(html)).toContain(words);
    expect(html).toContain('aria-label="Forget walmart"');
  });
  it("has categories and budgets as one list, changed in place", () => {
    const html = settings({ bills: [INVEST, { ...INVEST, id: "em", name: "Emergency fund", type: "saving", amount: 50 }] });
    const names = Array.from(html.matchAll(/aria-label="Name of ([^"]+)"/g), (m) => m[1]);
    expect(names.shift()).toBe("Pay"); // income comes first
    expect(names).toEqual(["Groceries", "Eating out", "Fun", "Shopping", "Other", "Index fund", "Emergency fund"]);
    for (const name of names) expect(html.includes(`aria-label="Remove ${name}"`), name).toBe(name !== "Other"); // entries without a home go there
    expect(html).toMatch(/aria-label="Set aside for Emergency fund"[^>]*value="50"/);
    expect(textOf(html)).toContain("+ Add category");
    expect(textOf(html.slice(html.indexOf("Categories and budgets"), html.indexOf("Repeats")))).not.toMatch(/Edit|Save|Kind/);
  });
  it("has income before spending, changed in place, and not again under Repeats", () => {
    const html = settings();
    for (const field of [/aria-label="Name of Pay"[^>]*value="Pay"/, /aria-label="Amount of Pay"[^>]*value="400"/, /aria-label="Next payday for Pay"[^>]*value="2027-01-15"/, /aria-label="How often for Pay"[^>]*>.*?<option value="biweekly" selected="">/]) expect(html).toMatch(field);
    expect(html.indexOf('aria-label="Name of Pay"')).toBeLessThan(html.indexOf('aria-label="Name of Groceries"'));
    expect(textOf(html)).toContain("Income per month: $866.67 Total limits per month: $0");
    expect(textOf(html)).toMatch(/Repeats 1 Rent Monthly/);
    const grant = { id: "g", name: "Grant", amount: 500, frequency: "once" as const, next: "2027-03-01" };
    expect(textOf(settings({ incomes: [grant] }))).toMatch(/Repeats 2 Grant One time/);
  });
  it("shows which costs are fixed, with a way to change each", () => {
    const html = settings({ bills: [{ id: "ph", name: "Phone", amount: 0, per: "month", type: "spending" }] });
    const chosen = (name: string) => html.match(new RegExp(`aria-label="${name}: fixed or flexible".*?aria-pressed="true"[^>]*>(\\w+)<`))?.[1];
    expect([chosen("Phone"), chosen("Groceries"), chosen("Other")]).toEqual(["Fixed", "Flexible", undefined]);
    expect(textOf(html)).toContain("Fixed costs 1 Nudge works this out by itself");
  });
  it("shows the invest goal the way it was typed", () => {
    const html = settings({ investGoals: [{ from: "2027-01", amount: 108.33, typed: { amount: 25, per: "week" } }] });
    expect(html).toMatch(/aria-label="Invest goal"[^>]*value="25"/);
    expect(html).toMatch(/aria-label="How often for the invest goal"[^>]*><option value="week" selected="">/);
  });
  it("starts forms from the saved values", () => {
    const goal = renderToStaticMarkup(<GoalForm {...props} state={now()} goal={{ id: "g", name: "Trip", amount: 300, date: "2027-03-10" }} close={nothing} />);
    for (const value of ["Trip", "300", "2027-03-10"]) expect(goal).toContain(`value="${value}"`);
    const income = renderToStaticMarkup(<RepeatForm {...props} state={now()} row={{ income: now().incomes[0] }} close={nothing} />);
    for (const value of ["Pay", "400", "2027-01-15"]) expect(income).toContain(`value="${value}"`);
    const rent = renderToStaticMarkup(<RepeatForm {...props} state={now()} row={{ payment: { ...RENT, next: "2027-02-01" } }} close={nothing} />);
    expect(rent).toContain('<option value="home" selected="">Housing</option>');
  });
  it("is the first page for new people, with only what they need", () => {
    const text = textOf(renderToStaticMarkup(<SettingsScreen {...props} state={blankState(WED)} canSave replace={nothing} onStart={nothing} />));
    expect(text).toMatch(/Set up Nudge .* Money in bank Card owed \(optional\) Income Pay that repeats\. It adds itself on each payday\. \+ Add income Categories and budgets Spending .* \+ Add category Investments Invest goal .* Total limits per month: \$0 .* Import .* Start $/);
    expect(text).not.toMatch(/Repeats|Forecast until|Match your bank|Start over/);
    expect(textOf(settings())).not.toContain("Set up Nudge");
  });
});

it("lets every part of an entry be changed, or the entry deleted", () => {
  const item = bought(WED, "cofee", 5.5);
  const edit = (changes = {}) => renderToStaticMarkup(<EditEntry {...props} item={{ ...item, ...changes }} state={now()} close={nothing} />);
  for (const value of ["cofee", "5.5", WED]) expect(edit()).toContain(`value="${value}"`);
  expect(edit()).toMatch(/aria-pressed="true"[^>]*>Eating out</);
  expect(textOf(edit())).toContain("Save Cancel Delete");
  const rent = renderToStaticMarkup(<EditEntry {...props} item={bought(WED, "Rent", 500, "home", "bill")} state={now()} close={nothing} />);
  expect(textOf(rent)).toContain("To stop it, go to Settings, then Repeats.");
  expect(textOf(edit())).not.toContain("repeats");
  expect(edit({ kind: "planned" })).not.toContain('aria-label="Category"');
});

it("says what numbers from a test copy would replace", () => {
  const arrived = stateWith({ balance: 1200.5, log: [bought(WED, "tacos", 9)] });
  const show = (here: NudgeState | null) => textOf(renderToStaticMarkup(<Arrived arrived={arrived} here={here} onUse={nothing} onKeep={nothing} />));
  expect(show(stateWith())).toContain("Coming in: $1,200.50 balance, 1 item logged. This replaces what's here: $3,000 balance, 0 items logged.");
  expect(show(null)).not.toContain("replaces");
});

it("shows numbers at once, without counting up", () => {
  expect(readdirSync(__dirname)).not.toContain("count-up.tsx");
  for (const file of readdirSync(__dirname).filter((name) => name.endsWith(".tsx") && !name.includes("test"))) expect(readFileSync(`${__dirname}/${file}`, "utf8"), file).not.toMatch(/<CountUp|requestAnimationFrame\(/);
});

it("has no icons or emoji", () => {
  for (const file of readdirSync(__dirname).filter((name) => name.endsWith(".tsx") && !name.includes("test"))) {
    expect(readFileSync(`${__dirname}/${file}`, "utf8"), file).not.toMatch(/lucide|\p{Extended_Pictographic}/u);
  }
});
