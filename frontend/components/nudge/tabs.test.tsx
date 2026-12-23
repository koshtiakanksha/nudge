/** What each tab shows for a given state. The maths is tested in lib/nudge. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "@/lib/nudge/fixtures";
import type { NudgeState } from "@/lib/nudge/state";
import { WeekTab } from "./week-tab";

const nothing = () => {};
const textOf = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const weekTab = (changes: Partial<NudgeState> = {}) =>
  textOf(renderToStaticMarkup(<WeekTab state={stateWith(changes)} today={WED} update={nothing} say={nothing} />));

describe("This week", () => {
  it("leads with the envelope budget, then the safe maximum", () => {
    const text = weekTab({ log: [bought(WED, "coffee", 5)] });
    expect(text).toMatch(/Left to spend this week \$148 of \$153 in envelopes · \$5 spent You could go up to \$\d+ and still keep your cushion\./);
  });
});
