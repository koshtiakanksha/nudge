/** What each tab shows for a given state. The maths is tested in lib/nudge. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "@/lib/nudge/fixtures";
import type { NudgeState } from "@/lib/nudge/state";
import { PlanTab } from "./plan-tab";
import { SetupTab } from "./setup-tab";
import { EditItem, WeekTab } from "./week-tab";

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

describe("Plan", () => {
  it("has Coming up for one-off costs and income", () => {
    const plans = [{ id: "p", name: "Concert", amount: 90, direction: "out" as const, date: "2027-03-15" }];
    const text = textOf(renderToStaticMarkup(<PlanTab state={stateWith({ plans })} today={WED} update={nothing} say={nothing} />));
    expect(text).toContain("Coming up One-off costs and income, like a concert or a refund. Concert Mar 15");
    expect(text).not.toMatch(/what if/i);
  });
});

describe("This week", () => {
  it("leads with the envelope budget, then the safe maximum", () => {
    const text = weekTab({ log: [bought(WED, "coffee", 5)] });
    expect(text).toMatch(/Left to spend this week \$148 of \$153 in envelopes · \$5 spent You could go up to \$\d+ and still keep your cushion\./);
  });
  it("reminds you to back up only when it's due", () => {
    expect(weekTab({ lastBackup: "2026-12-30" })).not.toContain("Time for a backup");
    expect(weekTab({ lastBackup: "2026-12-29" })).toContain("Time for a backup Your last one was Dec 29.");
    expect(weekTab({ lastBackup: null, startedOn: "2026-12-01" })).toContain("You haven't made one yet.");
  });
  it("offers amount, date and envelope when an item is tapped", () => {
    const item = bought(WED, "coffee", 5.5);
    const html = renderToStaticMarkup(<EditItem item={item} state={stateWith()} today={WED} update={nothing} say={nothing} close={nothing} />);
    expect(html).toContain('value="5.5"');
    expect(html).toContain(`value="${WED}"`);
    expect(html).toContain('<option value="eat" selected="">Eating out</option>');
    expect(renderToStaticMarkup(<EditItem item={{ ...item, kind: "planned" }} state={stateWith()} today={WED} update={nothing} say={nothing} close={nothing} />)).not.toContain("Envelope");
  });
});
