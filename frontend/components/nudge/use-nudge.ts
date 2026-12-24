"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { money } from "@/lib/nudge/money";
import { keepStorage } from "@/lib/nudge/device";
import { catchUp, type Filled } from "@/lib/nudge/schedule";
import { blankState, loadState, saveState, STORAGE_KEY, type NudgeState } from "@/lib/nudge/state";
import { upgrade } from "@/lib/nudge/upgrade";
import { ensureWeek } from "@/lib/nudge/week";
import { localToday } from "@/lib/student-plan";

export type Status = "loading" | "ready" | "unreadable" | "newer";
/** Shows a message, briefly if it's `quick`. With `undo`, it offers to take back the change just made. */
export type Say = (message: string, undo?: boolean, quick?: boolean) => void;

function filledText(filled: Filled[]): string {
  const shown = filled.slice(0, 3).map((f) => `${f.amount > 0 ? "+" : "−"}${money(Math.abs(f.amount))} ${f.name}`);
  const more = filled.length - shown.length;
  return `Filled in: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/** The saved state, kept up to date with the calendar, other tabs and this browser's storage. */
export function useNudge(say: Say) {
  const [view, setView] = useState<{ status: Status; state: NudgeState; today: string } | null>(null);
  const [canSave, setCanSave] = useState(true);
  const latest = useRef<NudgeState | null>(null); // so two changes in a row build on each other
  const before = useRef<NudgeState | null>(null); // what the last change started from

  const show = useCallback((state: NudgeState, today: string) => {
    latest.current = state;
    setView({ status: "ready", state, today });
  }, []);

  const save = useCallback((state: NudgeState) => {
    try {
      setCanSave(saveState(window.localStorage, state));
    } catch {
      setCanSave(false); // the browser blocks localStorage altogether
    }
  }, []);

  /** Brings older data up to date, fills in repeating items up to today and starts a new week if needed, then shows and saves the result. */
  const settle = useCallback(
    (state: NudgeState) => {
      const today = localToday();
      const caught = catchUp(upgrade(state, today), today);
      const next = caught.state.setupDone ? ensureWeek(caught.state, today) : caught.state;
      if (next !== state) save(next);
      if (caught.filled.length > 0) say(filledText(caught.filled));
      show(next, today);
    },
    [save, say, show]
  );

  useEffect(() => {
    const load = () => {
      const today = localToday();
      try {
        const loaded = loadState(window.localStorage);
        if (loaded.status === "ok") return settle(loaded.state);
        if (loaded.status !== "empty") {
          latest.current = null;
          return setView({ status: loaded.status, state: blankState(today), today });
        }
      } catch {
        setCanSave(false);
      }
      show(blankState(today), today);
    };
    load();

    // A page left open moves on to the new day.
    let day = localToday();
    const newDay = () => {
      if (document.visibilityState !== "visible" || localToday() === day) return;
      day = localToday();
      if (latest.current) settle(latest.current);
    };
    const otherTab = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) load();
    };
    const timer = window.setInterval(newDay, 60_000);
    document.addEventListener("visibilitychange", newDay);
    window.addEventListener("storage", otherTab);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", newDay);
      window.removeEventListener("storage", otherTab);
    };
  }, [settle, show]);

  const update = useCallback(
    (change: (state: NudgeState, today: string) => NudgeState) => {
      const today = localToday();
      if (!latest.current) return;
      const next = change(latest.current, today);
      if (next === latest.current) return;
      before.current = latest.current;
      show(next, today);
      save(next);
    },
    [save, show]
  );

  /** How to take back the last change. It does nothing, and says so, if something else has changed since. */
  const undoable = useCallback(() => {
    const [from, to] = [before.current, latest.current];
    return () => {
      if (!from || latest.current !== to) return false;
      show(from, localToday());
      save(from);
      return true;
    };
  }, [save, show]);

  const inUse = view?.status === "ready" && view.state.setupDone;
  useEffect(() => {
    if (inUse) keepStorage();
  }, [inUse]);

  /** Swaps in a whole new state: an imported backup, or a fresh start. */
  const replace = useCallback(
    (state: NudgeState) => {
      save(state);
      settle(state);
    },
    [save, settle]
  );

  return { view, canSave, update, replace, undoable };
}

export type Update = ReturnType<typeof useNudge>["update"];
