/** What each tab shows for a given state. The maths is tested in lib/nudge. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "@/lib/nudge/fixtures";
import type { NudgeState } from "@/lib/nudge/state";
import { makeBill, makeRepeating } from "@/lib/nudge/schedule";
import { Arrived } from "./address";
import { SortBadge } from "./app";
import { CategoryForm } from "./categories";
import { savedNote } from "./figures";
import { oneTimeNote } from "./one-time";
import { HistoryTab, Month, PastMonthForm, Year } from "./history-tab";
import { GoalForm, PlanTab } from "./plan-tab";
import { IncomeForm, SetupTab, Stores, UsualMonth } from "./setup-tab";
import { EditItem } from "./item-list";
import { WeekTab } from "./week-tab";

const nothing = () => {};
const textOf = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const weekTab = (changes: Partial<NudgeState> = {}) =>
  textOf(renderToStaticMarkup(<WeekTab state={stateWith(changes)} today={WED} update={nothing} say={nothing} />));

const setupTab = (changes: Partial<NudgeState> = {}) =>
  renderToStaticMarkup(<SetupTab state={stateWith(changes)} today={WED} canSave update={nothing} replace={nothing} say={nothing} onDone={nothing} />);

describe("credit card", () => {
  it("is optional in Setup, which still shows the bank's own balance", () => {
    expect(textOf(setupTab())).toContain("Card owed (optional)");
    expect(setupTab({ balance: 2800, cardOwed: 200 })).toContain('value="3000"');
  });
  it("is only asked for in Match your bank if there is one", () => {
    expect(weekTab()).not.toContain("Card owed now");
    expect(weekTab({ cardOwed: 0 })).toContain("Card owed now");
  });
});

describe("Categories in Setup", () => {
  const invest = { id: "inv", name: "Index fund", amount: 100, per: "month" as const, type: "investing" as const };
  it("are in four sections, each with its total for a month", () => {
    const text = textOf(setupTab({ categories: [makeBill("r", "Rent", 500, "month", "2027-02-01"), invest, ...stateWith({ bills: [] }).categories] }));
    expect(text).toMatch(/ Income \$866\.67 a month .* Savings None yet\..* Investments \$100 a month Index fund You add it \$100 \/month Add an investment Spending \$[\d,.]+ a month Rent Pays itself Feb 1 \$500 \/month Groceries You log it \$60 \/week/);
    expect(text).not.toMatch(/Bills that repeat|envelope/i);
  });
  it("starts from the saved values, and Other keeps its type", () => {
    const form = (category: Parameters<typeof CategoryForm>[0]["category"]) =>
      renderToStaticMarkup(<CategoryForm category={category} today={WED} end="2027-05-15" update={nothing} say={nothing} close={nothing} />);
    expect(form(invest)).toContain('<option value="investing" selected="">Investments</option>');
    expect(textOf(form(null))).toContain("Due date (optional)");
    const other = textOf(form(stateWith().categories.find((c) => c.id === "other")!));
    expect(other).not.toMatch(/Section|Due date|Remove/);
  });
});

describe("One time", () => {
  it("replaces Coming up on Plan", () => {
    const text = textOf(renderToStaticMarkup(<PlanTab state={stateWith()} today={WED} update={nothing} say={nothing} />));
    expect(text).not.toMatch(/coming up|what if/i);
    expect(text).toContain("Add it in Setup as One time");
  });
  it("can be picked for income and for categories, but not for Other", () => {
    const html = setupTab({ incomes: [makeRepeating("g", "Grant", 500, "once", "2027-02-10")], categories: [makeBill("c", "Concert", 90, "once", "2027-03-15"), ...stateWith().categories] });
    expect(html).toContain('<option value="once">One time</option>');
    expect(textOf(html)).toContain("Grant One time · Feb 10 $500");
    expect(textOf(html)).toContain("Concert Pays itself Mar 15 $90 one time");
    const other = stateWith().categories.find((c) => c.id === "other")!;
    const form = (category: typeof other | null) => renderToStaticMarkup(<CategoryForm category={category} today={WED} end="2027-05-15" update={nothing} say={nothing} close={nothing} />);
    expect(form(null)).toContain("One time");
    expect(form(other)).not.toContain("One time");
  });
  it("explains what the date does", () => {
    const note = (date: string) => oneTimeNote(date, WED, "2027-05-15");
    expect(note("2027-03-15")).toBe("Counted in your plan on Mar 15, then changes your balance by itself.");
    expect(note("2026-11-03")).toBe("Only goes in November 2026 in History. Your balance stays the same.");
    expect(note(WED)).toBe("Changes your balance now.");
    expect(note("2027-06-01")).toBe("Your plan ends on May 15, so it isn't counted yet.");
    expect(note("")).toBe("A future date goes in your plan. A past one only goes in History.");
  });
});

describe("History", () => {
  const props = { today: WED, update: nothing, say: nothing };
  const history = [{ month: "2026-11", totals: { groc: 300 } }];
  const month = (changes: Partial<NudgeState>, name: string, typeable = true) =>
    textOf(renderToStaticMarkup(<Month state={stateWith(changes)} month={name} current={name === "2027-01"} onType={typeable ? nothing : null} onDelete={nothing} />));
  it("opens on this month, with a way to add past ones", () => {
    const text = textOf(renderToStaticMarkup(<HistoryTab state={stateWith({ log: [bought(WED, "coffee", 5), bought(WED, "coffee", 6)] })} {...props} />));
    expect(text).toContain("January 2027");
    expect(text).toContain("Income $0 Savings so far -$11 Investments $0 Spending $11 Savings: more went out than came in.");
    expect(text).toContain("Top repeat purchases Coffee 2 times $11");
    expect(text).toContain("Add a past month");
  });
  it("lets typed months be edited or deleted, but not logged ones", () => {
    const typed = month({ history }, "2026-11");
    expect(typed).toContain("Income – Savings – Investments $0 Spending $300 No income added for this month.");
    expect(month({ history: [{ ...history[0], income: { pay: 800 } }] }, "2026-11")).toContain("Income $800 Savings $500 Investments $0 Spending $300 Income Pay $800");
    expect(typed).toContain("Groceries $300 of $260 $40 over");
    expect(typed).toContain("Edit totals Delete");
    expect(month({ log: [bought(WED, "coffee", 5)] }, "2027-01", false)).not.toContain("Delete");
  });
  it("shows a year of months to open, with the average, biggest and smallest", () => {
    const two = [...history, { month: "2026-12", totals: { eat: 100 } }];
    const html = renderToStaticMarkup(<Year state={stateWith({ history: two })} today={WED} year="2026" first="2026-11" move={nothing} onOpen={nothing} />);
    expect(html.match(/<button[^>]*aria-label="\w+ 2026,/g)).toHaveLength(12);
    expect(html).toContain('aria-label="November 2026, $300 spent"');
    expect(html).toContain('aria-label="March 2026, nothing added"');
    expect(textOf(html)).toContain("2 months have no income added, so Savings leaves them out.");
    expect(textOf(html)).toContain("Average spending 2 finished months $200 Average savings – Most spent November 2026 $300 Least spent December 2026 $100");
  });
  it("asks for one total per category, starting from what's known", () => {
    const html = renderToStaticMarkup(<PastMonthForm state={stateWith({ history })} {...props} first="2026-11" onClose={nothing} />);
    expect(textOf(html)).toContain("Edit November 2026");
    expect(html).toContain('value="300"');
    const blank = textOf(renderToStaticMarkup(<PastMonthForm state={stateWith()} {...props} first="2026-12" onClose={nothing} />));
    for (const label of ["Add a past month", "December 2026", "Income Pay", "Other income Spending Rent", "Groceries", "Eating out", "Fun", "Shopping", "Other"]) expect(blank).toContain(label);
  });
});

describe("This week", () => {
  it("leads with the category budget, then the safe maximum", () => {
    const text = weekTab({ log: [bought(WED, "coffee", 5)] });
    expect(text).toMatch(/Left to spend this week \$148 of \$153 budget · \$5 spent You could go up to \$\d+ and still keep your cushion\./);
  });
  it("shows a bill that paid itself, so its real amount can be put in", () => {
    const log = [bought(WED, "Rent", 500, "rent", "bill")];
    expect(weekTab({ log })).toMatch(/Recent .*Rent.*Paid automatically/);
  });
  it("lists bare amounts to sort, with a button per category", () => {
    const unsorted = { ...bought(WED, "purchase", 37, "other"), unsorted: true as const };
    expect(weekTab({ log: [unsorted] })).toContain("To sort (1) Already counted as spent. Until sorted, they're under Other. $37 Today Groceries Eating out Fun Shopping Other");
    expect(weekTab({ log: [bought(WED, "coffee", 5)] })).not.toContain("To sort");
  });
  it("has a badge only when there's something to sort", () => {
    const badge = (count: number) => textOf(renderToStaticMarkup(<SortBadge count={count} />));
    expect([badge(0), badge(2).trim(), badge(12).trim()]).toEqual(["", "2 2 to sort.", "9+ 12 to sort."]);
  });
  it("reminds you to back up only when it's due", () => {
    expect(weekTab({ lastBackup: "2026-12-30" })).not.toContain("Time for a backup");
    expect(weekTab({ lastBackup: "2026-12-29" })).toContain("Time for a backup Your last one was Dec 29.");
    expect(weekTab({ lastBackup: null, startedOn: "2026-12-01" })).toContain("You haven't made one yet.");
  });
  it("offers amount, date and category when an item is tapped", () => {
    const item = bought(WED, "coffee", 5.5);
    const html = renderToStaticMarkup(<EditItem item={item} state={stateWith()} today={WED} update={nothing} say={nothing} close={nothing} />);
    expect(html).toContain('value="5.5"');
    expect(html).toContain(`value="${WED}"`);
    expect(html).toContain('<option value="eat" selected="">Eating out</option>');
    expect(renderToStaticMarkup(<EditItem item={{ ...item, kind: "planned" }} state={stateWith()} today={WED} update={nothing} say={nothing} close={nothing} />)).not.toContain("Category");
  });
});

describe("changing and deleting", () => {
  const props = { today: WED, update: nothing, say: nothing };
  it("starts an income from its saved values", () => {
    const html = renderToStaticMarkup(<IncomeForm {...props} income={stateWith().incomes[0]} end="2027-05-15" close={nothing} />);
    for (const value of ["Pay", "400", "2027-01-15"]) expect(html).toContain(`value="${value}"`);
    expect(textOf(html)).toMatch(/Save Remove/);
  });
  it("starts a goal from its saved values", () => {
    const html = renderToStaticMarkup(<GoalForm {...props} state={stateWith()} goal={{ id: "g", name: "Trip", amount: 300, date: "2027-03-10" }} close={nothing} />);
    for (const value of ["Trip", "300", "2027-03-10"]) expect(html).toContain(`value="${value}"`);
    expect(textOf(html)).toMatch(/Save Remove/);
  });
  it("lets a purchase be renamed", () => {
    expect(renderToStaticMarkup(<EditItem {...props} item={bought(WED, "cofee", 5)} state={stateWith()} close={nothing} />)).toContain('value="cofee"');
  });
  it("lists remembered stores, and only when there are any", () => {
    expect(textOf(renderToStaticMarkup(<Stores {...props} state={stateWith({ learned: { walmart: "groc" } })} />))).toContain("Remembered stores (1)");
    expect(setupTab({ learned: { walmart: "groc" } })).toContain('aria-label="Remove walmart"');
    expect(textOf(setupTab())).not.toContain("Remembered stores");
  });
  it("shows a month's items in History, where they can be changed", () => {
    const log = [bought(WED, "tacos", 9), bought("2026-12-30", "older", 4)];
    const html = renderToStaticMarkup(<HistoryTab {...props} state={stateWith({ log })} />);
    expect(html).toContain('aria-label="Edit tacos"');
    expect(html).not.toContain("older");
  });
});

it("says what numbers from a test copy would replace", () => {
  const arrived = stateWith({ balance: 1200.5, log: [bought(WED, "tacos", 9)] });
  const show = (here: NudgeState | null) => textOf(renderToStaticMarkup(<Arrived arrived={arrived} here={here} onUse={nothing} onKeep={nothing} />));
  expect(show(stateWith())).toContain("Coming in: $1,200.50 balance, 1 item logged. This replaces what's here: $3,000 balance, 0 items logged.");
  expect(show(null)).not.toContain("replaces");
});

describe("what's saved", () => {
  const usual = (changes: Partial<NudgeState>) => textOf(renderToStaticMarkup(<UsualMonth state={stateWith(changes)} />));
  const save = { id: "em", name: "Emergency fund", amount: 100, per: "month" as const, type: "saving" as const };
  const invest = { id: "inv", name: "Index fund", amount: 50, per: "month" as const, type: "investing" as const };
  it("is worked out in Setup from income and categories", () => {
    const categories = [makeBill("r", "Rent", 500, "month", "2027-02-01"), save, invest, { id: "other", name: "Other", amount: 12, per: "week" as const, type: "spending" as const }];
    expect(usual({ categories })).toContain("Income $866.67 Savings $264.67 Investments $50 Spending $552 Savings: $100 set aside, $164.67 left in your account.");
    expect(usual({ incomes: [makeRepeating("p", "Pay", 500, "monthly", "2027-01-15")], categories })).toContain("Savings -$102 Investments $50 Spending $552 Savings: more goes out than comes in, even before the $100 set aside.");
    expect(usual({ incomes: [], categories })).toContain("Add income that repeats to see what you could save.");
  });
  it("says where the money went", () => {
    expect(savedNote({ saved: 520, aside: 150 })).toBe("$150 put aside, $370 left in your account.");
    expect(savedNote({ saved: 150, aside: 150 })).toBe("all of it put aside.");
    expect(savedNote({ saved: 100, aside: 150 })).toBe("$150 put aside, $50 more than you had left.");
    expect(savedNote({ saved: -40, aside: 0 })).toBe("more went out than came in.");
    expect(savedNote({ saved: -40, aside: 25 })).toBe("more went out than came in, even before the $25 put aside.");
    expect(savedNote({ saved: 500, aside: 0 })).toBeNull();
    expect(savedNote({ saved: null, aside: 150 })).toBe("$150 put aside.");
  });
});
