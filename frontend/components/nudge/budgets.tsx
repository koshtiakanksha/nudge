import { cn } from "@/lib/format";
import { budgets } from "@/lib/nudge/budgets";
import { exactMoney } from "@/lib/nudge/money";
import type { NudgeState } from "@/lib/nudge/state";
import { Heading, Meter } from "./ui";

/** One bar for each limit, then the bills. Nothing without limits. */
export function BudgetBars({ state, today }: { state: NudgeState; today: string }) {
  const found = budgets(state, today);
  if (!found) return null;
  return (
    <section aria-label="Budgets">
      <Heading>Budgets</Heading>
      <ul className="space-y-6">
        {found.rows.map((row) => (
          <li key={row.id}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">{row.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-slate">{row.amount}</span>
            </div>
            <Meter used={row.used} of={row.of} over={row.look === "over"} gray={row.look === "paid"} />
            <p className={cn("mt-1.5 text-sm", row.look === "over" ? "font-medium text-amber" : "text-slate")}>{row.note}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 border-t border-line pt-4">
        All budgets this month: <span className="tabular-nums">{exactMoney(found.used)}</span> of <span className="tabular-nums">{exactMoney(found.of)}</span>
      </p>
      {found.typedWeekly && <p className="mt-1 text-sm text-slate">Whole-month totals count here, but not in weekly or 2-week bars.</p>}
    </section>
  );
}
