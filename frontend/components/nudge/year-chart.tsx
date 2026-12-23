"use client";

import { useState } from "react";
import { cn } from "@/lib/format";
import { monthName, type YearMonth, type YearView } from "@/lib/nudge/history";
import { exactMoney, money } from "@/lib/nudge/money";

// Checked for color blindness side by side, and for contrast on the card. Gray is for Other.
const COLORS = ["#1f8a6d", "#d0602a", "#3a72c4", "#b07d00", "#8d4fc0", "#c94a7c"];
const OTHER_COLOR = "#8a918c";
const SAVED_COLOR = "#16231E";
// Striped, so it's told apart from savings without another color.
const INVESTED = `repeating-linear-gradient(0deg, ${SAVED_COLOR} 0 2px, transparent 2px 4px)`;
const colorOf = (index: number, id: string) => (id === "other" ? OTHER_COLOR : COLORS[index]);

function summary({ earned, spent, invested, saved }: YearMonth, show: (amount: number) => string): string {
  const out = `${invested > 0 ? `${show(invested)} invested, ` : ""}${show(spent)} spent`;
  return earned === null || saved === null ? out : `${show(earned)} in, ${show(saved)} saved, ${out}`;
}

/** Twelve bars of spending, split by category, each with a thin bar beside it for savings and investments. Tapping one opens that month. */
export function YearChart({ view, onOpen }: { view: YearView; onOpen: (month: string) => void }) {
  const [pointed, setPointed] = useState<string | null>(null);
  const month = view.months.find((m) => m.month === pointed);
  const hasInvesting = view.months.some((m) => m.invested > 0);
  const hasSaving = view.months.some((m) => (m.saved ?? 0) > 0);
  const parts = month?.parts.flatMap((amount, i) => (amount > 0 ? [`${view.groups[i].name} ${money(amount)}`] : [])).join(", ");
  const top = view.ticks[view.ticks.length - 1];
  const legend = view.groups
    .map((group, i) => ({ ...group, color: colorOf(i, group.id), used: view.months.some((m) => m.parts[i] > 0) }))
    .filter((group) => group.used)
    .concat(hasSaving ? [{ id: "saved", name: "Savings", color: SAVED_COLOR, used: true }] : [])
    .concat(hasInvesting ? [{ id: "invested", name: "Investments", color: INVESTED, used: true }] : []);

  return (
    <figure>
      <p aria-hidden className="min-h-10 text-sm">
        {month ? `${monthName(month.month)}: ${summary(month, money)}${parts ? ` · ${parts}` : ""}` : "Tap a month to open it."}
      </p>
      <div className="mt-3 flex">
        <div aria-hidden className="relative h-44 w-11 shrink-0 text-xs text-slate">
          {view.ticks.map((tick) => (
            <span key={tick} className="absolute right-2 translate-y-1/2 tabular-nums" style={{ bottom: `${(tick / top) * 100}%` }}>
              {money(tick)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 h-44">
            {view.ticks.map((tick) => (
              <div key={tick} className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-slate" : "border-line")} style={{ bottom: `${(tick / top) * 100}%` }} />
            ))}
          </div>
          <ul className="relative grid grid-cols-12">
            {view.months.map((m) => (
              <li key={m.month}>
                <button
                  type="button"
                  disabled={m.future}
                  aria-label={`${monthName(m.month)}, ${m.source ? summary(m, exactMoney) : m.future ? "not here yet" : "nothing added"}`}
                  onClick={() => onOpen(m.month)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(m.month)}
                  onPointerLeave={() => setPointed(null)}
                  onFocus={() => setPointed(m.month)}
                  onBlur={() => setPointed(null)}
                  className="group block w-full"
                >
                  <span className="flex h-44 items-end justify-center gap-0.5 rounded-sm group-enabled:group-hover:bg-moss/5">
                    <span className="flex h-full w-3/5 max-w-6 flex-col-reverse">
                      {m.parts.map(
                        (amount, i) =>
                          amount > 0 && (
                            <span
                              key={view.groups[i].id}
                              // The see-through edge leaves a gap between categories.
                              className="border-t-2 border-transparent bg-clip-padding last:rounded-t-md"
                              style={{ height: `${(amount / top) * 100}%`, minHeight: 4, backgroundColor: colorOf(i, view.groups[i].id) }}
                            />
                          )
                      )}
                    </span>
                    {((m.saved ?? 0) > 0 || m.invested > 0) && (
                      <span className="flex h-full w-1/5 max-w-2 flex-col-reverse gap-px">
                        <span style={{ height: `${(Math.max(0, m.saved ?? 0) / top) * 100}%`, background: SAVED_COLOR }} />
                        <span style={{ height: `${(Math.max(0, m.invested) / top) * 100}%`, background: INVESTED }} />
                      </span>
                    )}
                  </span>
                  <span className={cn("block pb-2 pt-1.5 text-center text-xs", m.source ? "text-ink" : "text-slate")}>{monthName(m.month).charAt(0)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate">
        {legend.map(({ id, name, color }) => (
          <span key={id} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: color }} />
            <span className="min-w-0 break-words">{name}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
