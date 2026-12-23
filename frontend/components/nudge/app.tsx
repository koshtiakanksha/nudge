"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, CalendarDays, LineChart, Settings2 } from "lucide-react";
import { cn } from "@/lib/format";
import { toSort } from "@/lib/nudge/actions";
import { blankState } from "@/lib/nudge/state";
import { ArrivingNumbers, TestCopyNotice } from "./address";
import { HistoryTab } from "./history-tab";
import { PlanTab } from "./plan-tab";
import { ImportButton, SetupTab } from "./setup-tab";
import { Button, Card } from "./ui";
import { useNudge, type Say } from "./use-nudge";
import { WeekTab } from "./week-tab";

const TABS = [
  { id: "week", label: "This week", Icon: CalendarDays },
  { id: "plan", label: "Plan", Icon: LineChart },
  { id: "history", label: "History", Icon: BarChart3 },
  { id: "setup", label: "Setup", Icon: Settings2 },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** The one-screen version, for people who don't want the details. */
const SIMPLE_PAGE = "/quick";

const TOAST_MS = 3500;
const UNDO_MS = 8000; // longer, so there's time to reach it

/** The tab is kept in the address (#plan), so Back and refresh work. */
function useTab(): [Tab | null, (tab: Tab) => void] {
  const [tab, setTab] = useState<Tab | null>(null);
  useEffect(() => {
    const read = () => {
      setTab(TABS.find((t) => `#${t.id}` === window.location.hash)?.id ?? null);
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const open = useCallback((next: Tab) => void (window.location.hash = next), []);
  return [tab, open];
}

/** How many purchases are waiting for a category. */
export function SortBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="absolute -right-3 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-clay px-1 text-[11px] font-semibold leading-none text-white">
      <span aria-hidden>{count > 9 ? "9+" : count}</span>
      <span className="sr-only">{count} to sort.</span>
    </span>
  );
}

export function NudgeApp() {
  const [toast, setToast] = useState<{ message: string; undo?: () => boolean } | null>(null);
  const timer = useRef<number>();
  const undoLast = useRef<() => () => boolean>();
  const say = useCallback<Say>((message, undo) => {
    setToast({ message, undo: undo ? undoLast.current?.() : undefined });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), undo ? UNDO_MS : TOAST_MS);
  }, []);
  const { view, canSave, update, replace, undoable } = useNudge(say);
  undoLast.current = undoable;
  const [chosen, openTab] = useTab();
  const tab = chosen ?? (view?.state.setupDone ? "week" : "setup");
  const ready = view?.status === "ready";

  return (
    <div className="mx-auto max-w-lg px-4 pb-28">
      <header className="flex h-14 items-center justify-between">
        <span className="font-display text-xl font-semibold tracking-tight text-moss">Nudge</span>
        <Link href={SIMPLE_PAGE} className="flex h-11 items-center rounded-full border border-moss/50 px-4 text-sm font-medium text-moss hover:bg-moss/5">
          Just a quick answer
        </Link>
      </header>

      {ready && <TestCopyNotice state={view.state} say={say} />}
      {view && view.status !== "newer" && (
        <ArrivingNumbers
          state={ready ? view.state : null}
          onUse={(arrived) => {
            say("Your numbers are here.");
            replace(arrived);
            openTab("week");
          }}
        />
      )}

      <main>
        {!view && <p className="text-sm text-slate">Loading…</p>}
        {view?.status === "newer" && (
          <Card>
            <h1 className="font-display text-xl font-semibold">This page is out of date</h1>
            <p className="mt-1 text-sm text-slate">Your numbers are safe. They were saved by a newer Nudge, so reload while you&apos;re online to get it.</p>
            <Button primary className="mt-3 w-full" onClick={() => window.location.reload()}>
              Reload
            </Button>
          </Card>
        )}
        {view?.status === "unreadable" && (
          <Card>
            <h1 className="font-display text-xl font-semibold">Your saved numbers can&apos;t be read</h1>
            <p className="mt-1 text-sm text-slate">Nothing has been deleted. Import a backup to carry on, or start fresh, which replaces them.</p>
            <div className="mt-3 grid grid-cols-2 items-start gap-3">
              <ImportButton hasData={false} replace={replace} say={say} />
              <Button onClick={() => window.confirm("Replace the unreadable data with a fresh start?") && replace(blankState(view.today))}>Start fresh</Button>
            </div>
          </Card>
        )}
        {ready && tab === "setup" && (
          <SetupTab state={view.state} today={view.today} canSave={canSave} update={update} replace={replace} say={say} onDone={() => openTab("week")} />
        )}
        {ready && tab !== "setup" && !view.state.setupDone && (
          <>
            <h1 className="font-display text-2xl font-semibold">{TABS.find((t) => t.id === tab)?.label}</h1>
            <a href="#setup" className="mt-1 flex h-11 items-center font-medium text-moss underline underline-offset-2">
              Finish Setup first
            </a>
          </>
        )}
        {ready && tab === "week" && view.state.setupDone && <WeekTab state={view.state} today={view.today} update={update} say={say} />}
        {ready && tab === "plan" && view.state.setupDone && <PlanTab state={view.state} today={view.today} update={update} say={say} />}
        {ready && tab === "history" && view.state.setupDone && <HistoryTab state={view.state} today={view.today} update={update} say={say} />}
      </main>

      {ready && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-lg">
            {TABS.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={tab === id ? "page" : undefined}
                className={cn("flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs", tab === id ? "font-semibold text-moss" : "text-slate")}
              >
                <span className="relative">
                  <Icon aria-hidden size={20} />
                  {id === "week" && <SortBadge count={toSort(view.state).length} />}
                </span>
                {label}
              </a>
            ))}
          </div>
        </nav>
      )}

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 flex justify-center pb-[env(safe-area-inset-bottom)]">
        {toast && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-md bg-ink px-4 text-sm text-paper">
            <p className="py-2.5">{toast.message}</p>
            {toast.undo && (
              <button
                type="button"
                className="-mr-2 h-11 shrink-0 px-2 font-semibold underline underline-offset-2"
                onClick={() => say(toast.undo?.() ? "Undone." : "Something else changed since, so that can't be undone.")}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
