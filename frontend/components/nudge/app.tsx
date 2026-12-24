"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { monthOf } from "@/lib/nudge/history";
import { blankState } from "@/lib/nudge/state";
import { AddScreen, type Draft } from "./add-screen";
import { ArrivingNumbers, TestCopyNotice } from "./address";
import { ImportButton } from "./backup";
import { InsightsScreen } from "./insights-screen";
import { MonthScreen } from "./month-screen";
import { SettingsScreen, Welcome } from "./settings-screen";
import { Button, Card } from "./ui";
import { useNudge, type Say } from "./use-nudge";

type Screen = "month" | "add" | "insights" | "settings";
/** The addresses from before there were three screens still work. */
const ADDRESSES: Record<string, Screen> = { month: "month", add: "add", insights: "insights", settings: "settings", week: "month", history: "month", plan: "insights", setup: "settings" };

const TOAST_MS = 3500;
const UNDO_MS = 8000; // longer, so there's time to reach it

/** The screen is kept in the address (#insights), so Back and refresh work. */
function useScreen(): [Screen, (screen: Screen) => void] {
  const [screen, setScreen] = useState<Screen>("month");
  useEffect(() => {
    const read = () => {
      setScreen(ADDRESSES[window.location.hash.slice(1)] ?? "month");
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const open = useCallback((next: Screen) => void (window.location.hash = next), []);
  return [screen, open];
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
  const [screen, open] = useScreen();
  const [chosenMonth, setMonth] = useState<string | null>(null);
  /** The month is being filled in as one total for each category. */
  const [whole, setWhole] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const ready = view?.status === "ready";
  const started = ready && view.state.setupDone;
  const month = chosenMonth ?? (view ? monthOf(view.today) : "");
  useEffect(() => {
    if (screen !== "add") setDraft(null);
  }, [screen]);

  const lists = view && { state: view.state, today: view.today, update, say };

  /** Back to the current month and its entries. */
  const home = () => {
    setMonth(null);
    setWhole(false);
  };
  const link = (id: Screen, label: string) => (
    <a href={`#${id}`} onClick={() => id === "month" && home()} aria-current={screen === id ? "page" : undefined} className={cn("flex h-14 flex-1 items-center justify-center text-sm", screen === id ? "font-medium text-ink" : "text-slate")}>
      {label}
    </a>
  );

  return (
    <div className="nudge min-h-screen bg-paper text-ink">
      <div className="mx-auto max-w-lg px-5 pb-32 pt-[env(safe-area-inset-top)]">
        <header className="flex h-14 items-center justify-between">
          <a href="#month" onClick={home} className="flex h-11 items-center font-display text-lg text-moss">
            Nudge
          </a>
          {started && (
            <a href="#settings" aria-current={screen === "settings" ? "page" : undefined} className="flex h-11 items-center text-sm text-slate underline-offset-4 hover:underline">
              Settings
            </a>
          )}
        </header>

        {ready && <TestCopyNotice state={view.state} say={say} />}
        {view && view.status !== "newer" && (
          <ArrivingNumbers
            state={ready ? view.state : null}
            onUse={(arrived) => {
              say("Your numbers are here.");
              replace(arrived);
              open("month");
            }}
          />
        )}

        <main>
          {!view && <p className="text-sm text-slate">Loading…</p>}
          {view?.status === "newer" && (
            <Card>
              <h1 className="font-display text-xl">This page is out of date</h1>
              <p className="mt-1 text-sm text-slate">Your numbers are safe. They were saved by a newer Nudge, so reload while you&apos;re online to get it.</p>
              <Button primary className="mt-3 w-full" onClick={() => window.location.reload()}>
                Reload
              </Button>
            </Card>
          )}
          {view?.status === "unreadable" && (
            <Card>
              <h1 className="font-display text-xl">Your saved numbers can&apos;t be read</h1>
              <p className="mt-1 text-sm text-slate">Nothing has been deleted. Import a backup to carry on, or start fresh, which replaces them.</p>
              <div className="mt-3 grid grid-cols-2 items-start gap-3">
                <ImportButton hasData={false} replace={replace} say={say} />
                <Button onClick={() => window.confirm("Replace the unreadable data with a fresh start?") && replace(blankState(view.today))}>Start fresh</Button>
              </div>
            </Card>
          )}
          {ready && lists && !started && <Welcome {...lists} replace={replace} onDone={() => open("month")} />}
          {started && lists && screen === "month" && (
            <MonthScreen
              {...lists}
              month={month}
              setMonth={setMonth}
              whole={whole}
              setWhole={setWhole}
              onAdd={(start) => {
                setDraft(start);
                open("add");
              }}
            />
          )}
          {started && lists && screen === "add" && (
            <AddScreen
              key={draft ? "draft" : "blank"}
              {...lists}
              draft={draft}
              onSaved={(saved) => {
                setMonth(saved);
                setWhole(false);
                open("month");
              }}
            />
          )}
          {started && lists && screen === "insights" && <InsightsScreen {...lists} month={month} setMonth={setMonth} onEntries={() => (setWhole(false), open("month"))} />}
          {started && lists && screen === "settings" && (
            <SettingsScreen
              {...lists}
              canSave={canSave}
              replace={replace}
              onMonth={(past) => {
                setMonth(past);
                setWhole(true);
                open("month");
              }}
            />
          )}
        </main>
      </div>

      {started && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-lg items-center px-5">
            {link("month", "This month")}
            <a href="#add" aria-current={screen === "add" ? "page" : undefined} className="flex h-11 items-center rounded-full bg-moss px-8 font-medium text-paper hover:bg-moss2">
              Add
            </a>
            {link("insights", "Insights")}
          </div>
        </nav>
      )}

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 flex justify-center pb-[env(safe-area-inset-bottom)]">
        {toast && (
          <div className="settle pointer-events-auto flex items-center gap-3 rounded-3xl bg-ink px-5 text-sm text-paper">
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
