/** Patterns in the user's own log. */
import { addDays } from "../runway";
import { daysBetween, monthStart, mondayOf, weekday } from "./dates";
import { actualPerWeek, envelopesPerWeek, loggedDays } from "./forecast";
import { add, money } from "./money";
import { makeRepeating, nextAfter } from "./schedule";
import { isEveryday, newId, type Envelope, type LogItem, type NudgeState, type RepeatingItem } from "./state";
import { spentBetween } from "./week";

const MIN_PURCHASES = 6;
const MIN_DAYS = 7;

export interface Insight {
  kind: "early" | "top" | "repeat" | "weekend" | "payday" | "monthly" | "pace";
  text: string;
  /** For "monthly": the bill to offer. `key` is what to dismiss if the answer is no. */
  bill?: { key: string; item: RepeatingItem };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const total = (items: LogItem[]) => add(...items.map((l) => l.amount));

function groupBy(items: LogItem[], key: (item: LogItem) => string): [string, LogItem[]][] {
  const groups = new Map<string, LogItem[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return Array.from(groups);
}

export function envelopeUse(state: NudgeState, today: string): { envelope: Envelope; used: number; over: number }[] {
  return state.envelopes.map((envelope) => {
    const from = envelope.per === "week" ? mondayOf(today) : monthStart(today);
    const used = total(state.log.filter((l) => isEveryday(l) && l.envelope === envelope.id && l.date >= from && l.date <= today));
    return { envelope, used, over: Math.max(0, add(used, -envelope.limit)) };
  });
}

export function insights(state: NudgeState, today: string): Insight[] {
  // Money back isn't a purchase, so patterns leave it out.
  const log = state.log.filter((l) => isEveryday(l) && l.amount > 0);
  const days = loggedDays(state, today);
  if (log.length < MIN_PURCHASES || days < MIN_DAYS) {
    const count = `${log.length} ${log.length === 1 ? "purchase" : "purchases"}`;
    return [{ kind: "early", text: `Patterns show up here after a week of logging. So far: ${count}, ${money(total(log))}.` }];
  }

  const found: Insight[] = [];
  const recent = log.filter((l) => l.date > addDays(today, -30) && l.date <= today);
  const typed = recent.filter((l) => l.kind !== "match");

  const [top] = groupBy(recent, (l) => l.envelope).sort((a, b) => total(b[1]) - total(a[1]));
  if (top) {
    const name = state.envelopes.find((e) => e.id === top[0])?.name ?? "Other";
    const share = Math.round((total(top[1]) / total(recent)) * 100);
    found.push({ kind: "top", text: `${name} is ${share}% of your spending in the last 30 days (${money(total(top[1]))}).` });
  }

  groupBy(typed, (l) => l.text.split(" ")[0])
    .filter(([word, items]) => word !== "purchase" && items.length >= 3)
    .sort((a, b) => total(b[1]) - total(a[1]))
    .slice(0, 2)
    .forEach(([word, items]) => {
      const spent = total(items);
      const yearly = (spent / Math.min(30, days)) * 365;
      found.push({ kind: "repeat", text: `${capital(word)}: ${items.length} times in ${Math.min(30, days)} days, ${money(spent)}. That's about ${money(yearly)} a year.` });
    });

  const window = Math.min(28, days);
  if (days >= 10) {
    const dates = Array.from({ length: window }, (_, i) => addDays(today, -i));
    const average = (list: string[]) => Math.max(0, add(...list.map((d) => spentBetween(state, d, d)))) / list.length;
    const weekend = average(dates.filter((d) => weekday(d) >= 5));
    const weekdays = average(dates.filter((d) => weekday(d) < 5));
    const ratio = weekend / weekdays;
    if (weekdays > 0 && ratio > 1.3) {
      found.push({ kind: "weekend", text: `Weekends cost you ${ratio.toFixed(1)}× a weekday (${money(weekend)} vs ${money(weekdays)} a day).` });
    } else if (weekdays > 0 && ratio < 0.75) {
      found.push({ kind: "weekend", text: `You spend less on weekends: ${money(weekend)} vs ${money(weekdays)} a day on weekdays.` });
    }
  }

  // Only paydays with three full days after them that the log covers.
  const logStart = addDays(today, 1 - days);
  const paydays = state.paydays.filter((d) => d >= addDays(today, -35) && d >= logStart && addDays(d, 2) <= today);
  const normalDay = spentBetween(state, addDays(today, 1 - window), today) / window;
  if (paydays.length > 0 && normalDay > 0) {
    const afterPay = add(...paydays.map((d) => spentBetween(state, d, addDays(d, 2)))) / paydays.length / 3;
    if (afterPay / normalDay > 1.3) {
      found.push({ kind: "payday", text: `In the 3 days from payday you spend ${(afterPay / normalDay).toFixed(1)}× your normal day.` });
    }
  }

  for (const [key, items] of groupBy(log.filter((l) => l.kind !== "match"), (l) => l.text)) {
    if (key === "purchase" || items.length < 2 || state.dismissed.includes(key) || state.bills.some((b) => b.name.toLowerCase() === key)) continue;
    const [before, last] = [...items].sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
    const gap = daysBetween(before.date, last.date);
    const similar = Math.abs(before.amount - last.amount) <= Math.max(1, before.amount * 0.1);
    if (gap < 26 || gap > 35 || !similar || daysBetween(last.date, today) > 35) continue;
    // Built from the last charge, so one on the 31st keeps that day.
    const item = makeRepeating(newId(), capital(key), last.amount, "monthly", last.date);
    found.push({
      kind: "monthly",
      text: `${capital(key)} (${money(last.amount)}) looks monthly. Add it as a bill so it's planned for?`,
      bill: { key, item: { ...item, next: nextAfter(item, today) } },
    });
  }

  const actual = actualPerWeek(state, today);
  if (actual !== null) {
    found.push({ kind: "pace", text: `Your real pace is ${money(actual)}/week vs ${money(envelopesPerWeek(state))} in envelopes. The forecast uses the middle of the two.` });
  }
  return found;
}
