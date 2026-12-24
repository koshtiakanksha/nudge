/** What each screen shows for a given state. The maths is tested in lib/nudge. */
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "@/lib/nudge/fixtures";
import type { NudgeState } from "@/lib/nudge/state";
import { makeBill } from "@/lib/nudge/schedule";
import { AddScreen, type Draft } from "./add-screen";
import { Arrived } from "./address";
import { CategoryForm } from "./categories";
import { EditEntry } from "./edit-entry";
import { GoalForm } from "./goals";
import { InsightsScreen } from "./insights-screen";
import { MonthScreen } from "./month-screen";
import { Recap } from "./recap";
import { RepeatForm } from "./repeats";
import { SettingsScreen, Welcome } from "./settings-screen";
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
const monthHtml = (changes: Partial<NudgeState> = {}, month = "2027-01") => renderToStaticMarkup(<MonthScreen {...props} state={now(changes)} month={month} setMonth={nothing} onAdd={nothing} tab="entries" setTab={nothing} />);
const month = (changes: Partial<NudgeState> = {}, name?: string) => textOf(monthHtml(changes, name));
const settings = (changes: Parameters<typeof stateWith>[0] = {}) => renderToStaticMarkup(<SettingsScreen {...props} state={now(changes)} canSave replace={nothing} onMonth={nothing} />);
const add = (draft: Draft | null = null, changes: Partial<NudgeState> = {}) => renderToStaticMarkup(<AddScreen {...props} state={now(changes)} draft={draft} onSaved={nothing} />);

describe("This month", () => {
  it("leads with the share and amount kept, then In, Spent and Invested", () => {
    const text = month({ log: [pay(1000), bought(WED, "walmart", 600, "groc"), bought(WED, "vanguard", 100, "inv", "saving")] });
    expect(text).toMatch(/January 2027 › 30% of income kept \$300 kept In \$1,000 Spent \$600 Invested \$100 Today/);
  });
  it("says so when there's no income, or more went out than came in", () => {
    expect(month()).toContain("– of income kept Nothing here yet.");
    expect(month({ log: [bought(WED, "tacos", 9)] })).toContain("No income added for this month yet.");
    expect(month({ log: [pay(100), bought(WED, "shoes", 150)] })).toContain("-50% of income kept -$50 kept More went out than came in.");
  });
  it("shows the budget and goal only if they're set", () => {
    expect(month({ budget: 900, investGoals: [{ from: "2027-01", amount: 100 }] })).toContain("Spent $0 of $900 Invested $0 of $100");
    expect(month()).toContain("Spent $0 Invested $0");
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
    expect(text).toContain("62% of income kept $500 kept Add to November");
    expect(text).toContain("Totals you typed Pay +$800 Edit Groceries $300 Edit See November's recap Delete everything in November");
    const form = renderToStaticMarkup(<TypedMonthForm {...props} state={now({ history })} month="2026-11" setMonth={nothing} onDirty={nothing} />);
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
    const on = (today: string) => textOf(renderToStaticMarkup(<MonthScreen {...props} today={today} state={state} month={today.slice(0, 7)} setMonth={nothing} onAdd={nothing} tab="entries" setTab={nothing} />));
    expect(on("2027-01-01")).toContain("In December you spent $4");
    expect(on("2027-01-01")).toContain("Close recap");
    expect(on("2027-01-09")).not.toContain("Close recap");
    expect(renderToStaticMarkup(<Recap state={state} month="2026-12" onClose={nothing} />).match(/aria-label="Card \d of 3"/g)).toHaveLength(3);
  });
});

describe("older months", () => {
  const back = (html: string) => html.match(/<button[^>]*aria-label="Earlier"[^>]*>/)![0];
  const form = (changes: Partial<NudgeState>, first: string) => renderToStaticMarkup(<TypedMonthForm {...props} state={now(changes)} month={first} setMonth={nothing} onDirty={nothing} />);
  it("can be reached when they're empty, back to 2000", () => {
    expect(back(monthHtml())).not.toContain('disabled=""');
    expect(back(monthHtml({}, "2019-05"))).not.toContain('disabled=""');
    expect(back(monthHtml({}, "2000-01"))).toContain('disabled=""');
  });
  it("offer to add an entry, and a whole month while they're empty", () => {
    expect(month({}, "2026-11")).toContain("Nothing here yet. Add to November Add a whole month");
    expect(month()).not.toContain("Add a whole month");
    expect(month({ log: [bought("2026-11-05", "tacos", 9)] }, "2026-11")).not.toContain("Add a whole month");
  });
  it("start Add on a day in that month", () => {
    expect(add({ date: "2026-11-30" })).toContain('value="2026-11-30"');
    expect(textOf(add({ date: "2026-11-30" }))).toContain("your balance stays the same");
  });
  it("can be typed as one total each, for income, spending and invested", () => {
    const html = form({}, "2026-11");
    expect(textOf(html)).toMatch(/Month .* In Pay Other income Spending Housing Groceries .* Invested Index fund Save $/);
    expect(html).toContain('<option value="2026-11" selected="">November 2026</option>');
    expect(form({}, "2019-05")).toContain('<option value="2019-05" selected="">May 2019</option>');
    expect(textOf(form({ bills: [] } as Partial<NudgeState>, "2026-11"))).toContain("Invested Investments"); // even without a category for it
  });
  it("start from entries that are already there", () => {
    const html = form({ log: [bought("2026-11-05", "tacos", 9)] }, "2026-11");
    expect(html).toContain('value="9"');
    expect(textOf(html)).toContain("This starts from the entries you have.");
  });
  it("have tabs for entries and totals, which this month doesn't", () => {
    expect(month({}, "2026-11")).toContain("November 2026 › Entries Month totals");
    expect(month()).not.toContain("Month totals");
    const totals = renderToStaticMarkup(<MonthScreen {...props} state={now()} month="2026-11" setMonth={nothing} onAdd={nothing} tab="totals" setTab={nothing} />);
    expect(textOf(totals)).toContain("Your balance stays the same. In Pay");
  });
  it("show an entry added later once, not among the typed totals", () => {
    const history = [{ month: "2025-12", totals: { groc: 50 } }];
    const text = month({ history, log: [{ ...bought("2025-12-31", "gift", 25, "other"), historyOnly: true, onTop: true }] }, "2025-12");
    expect(text).toContain("Spent $75");
    expect(text).toContain("Totals you typed Groceries $50 Edit Wednesday, Dec 31 Gift Other $25 Edit");
  });
  it("can be deleted where they're edited", () => {
    expect(textOf(form({ history: [{ month: "2026-11", totals: { groc: 5 } }] }, "2026-11"))).toContain("Save Delete totals");
    expect(textOf(form({}, "2026-11"))).not.toContain("Delete");
  });
  it("are listed in Settings, to edit or add", () => {
    const text = textOf(settings({ history: [{ month: "2026-10", totals: { groc: 5 } }, { month: "2026-11", totals: { groc: 5 } }] }));
    expect(text).toMatch(/Past months 2 .*November 2026 Edit October 2026 Edit Add a whole month/);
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
    const order = ["Month Year ‹ January 2027 ›", "Kept $920", "Savings rate 92%", "Spent $80", "Invested $0", "Where it went", "Top places", "When you spend", "Investing In 2027", "Forecast By May 15, at this pace: $", "Worth knowing"];
    const found = order.map((words) => text.indexOf(words));
    expect(found).not.toContain(-1);
    expect(found).toEqual([...found].sort((x, y) => x - y));
  });
  it("shows changes in green when down and amber when up", () => {
    const text = textOf(show("month"));
    expect(text).toContain("Kept $920 $500 more than by Dec 6");
    expect(text).toContain("Groceries $60 -25% Eating out $20 new Changes are against what you'd spent by Dec 6.");
    expect(show("month")).toMatch(/text-moss">-25%/);
    expect(show("month", { log: [...log, bought(WED, "aldi", 60, "groc")] })).toMatch(/text-amber">\+50%/);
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
  it("says so when a period is empty, and keeps the forecast", () => {
    const text = textOf(show("month", {}, "2026-11"));
    expect(text).toContain("Nothing added for November yet. Investing");
    expect(text).toContain("Forecast By May 15");
    expect(text).not.toContain("Top places");
  });
  it("explains why a typed month has no places or days", () => {
    const text = textOf(show("month", { history: [{ month: "2026-11", totals: { groc: 300 }, income: { pay: 800 } }] }, "2026-11"));
    expect(text).toContain("Kept $500");
    expect(text.match(/This needs single entries/g)).toHaveLength(2);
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
    for (const words of ['value="60"', 'value="35"', 'placeholder="No limit"', 'aria-label="Groceries limit is for"']) expect(html).toContain(words);
    expect(textOf(html)).toContain("Doesn't include Rent, $500 a month. That has its own bar.");
    expect(textOf(html)).toContain("Monthly total $1,166.67");
    expect(textOf(html)).not.toContain("Or one total");
  });
});

describe("Settings", () => {
  it("has the optional budget and goal, and everything that was in Setup", () => {
    const html = settings({ budget: 900, investGoals: [{ from: "2026-12", amount: 100 }], balance: 2800, cardOwed: 200, learned: { walmart: "groc" } });
    for (const value of ["900", "100", "3000", "200", "2027-05-15"]) expect(html).toContain(`value="${value}"`);
    for (const words of ["Let go of the $100 waiting", "Match your bank", "Card owed now", "Pay Every 2 weeks, next Jan 15 +$400", "Rent Monthly, next Feb 1 $500", "Remembered stores", "Export", "Import", "Start over"]) expect(textOf(html)).toContain(words);
    expect(html).toContain('aria-label="Forget walmart"');
  });
  it("lists categories by name only, with what savings set aside", () => {
    const text = textOf(settings({ bills: [INVEST, { ...INVEST, id: "em", name: "Emergency fund", type: "saving", amount: 50 }] }));
    expect(text).toContain("Spending Groceries Eating out Fun Shopping Other Investments Index fund Savings Emergency fund $50 a month");
    expect(text).not.toMatch(/envelope|bills/i);
  });
  it("starts forms from the saved values", () => {
    const goal = renderToStaticMarkup(<GoalForm {...props} state={now()} goal={{ id: "g", name: "Trip", amount: 300, date: "2027-03-10" }} close={nothing} />);
    for (const value of ["Trip", "300", "2027-03-10"]) expect(goal).toContain(`value="${value}"`);
    const income = renderToStaticMarkup(<RepeatForm {...props} state={now()} row={{ income: now().incomes[0] }} close={nothing} />);
    for (const value of ["Pay", "400", "2027-01-15"]) expect(income).toContain(`value="${value}"`);
    const rent = renderToStaticMarkup(<RepeatForm {...props} state={now()} row={{ payment: { ...RENT, next: "2027-02-01" } }} close={nothing} />);
    expect(rent).toContain('<option value="home" selected="">Housing</option>');
    const other = textOf(renderToStaticMarkup(<CategoryForm {...props} category={now().categories.at(-1)!} close={nothing} />));
    expect(other).not.toMatch(/Kind|Remove/);
  });
  it("starts new people with two questions", () => {
    const text = textOf(renderToStaticMarkup(<Welcome {...props} state={now({ setupDone: false, balance: 0 })} replace={nothing} onDone={nothing} />));
    expect(text).toContain("Money in bank now Look ahead to Start");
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

it("has no icons or emoji", () => {
  for (const file of readdirSync(__dirname).filter((name) => name.endsWith(".tsx") && !name.includes("test"))) {
    expect(readFileSync(`${__dirname}/${file}`, "utf8"), file).not.toMatch(/lucide|\p{Extended_Pictographic}/u);
  }
});
