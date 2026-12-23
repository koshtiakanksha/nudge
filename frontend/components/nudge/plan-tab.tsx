"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/format";
import { addGoal, addPlan, dismissMonthly, removeFromPlan, saveCategory } from "@/lib/nudge/actions";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { forecast } from "@/lib/nudge/forecast";
import { insights } from "@/lib/nudge/insights";
import { exactMoney, money } from "@/lib/nudge/money";
import { balanceText, planHeadline, setAsidePerWeek, weekRows, comingUpText } from "@/lib/nudge/plan-view";
import { guessComingUp } from "@/lib/nudge/quick-add";
import { planEnd } from "@/lib/nudge/schedule";
import { newId, type NudgeState, type PlannedItem } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { ForecastChart } from "./forecast-chart";
import { AMOUNT_ERROR, Button, Card, Heading, RemoveButton, TextField } from "./ui";
import type { Update } from "./use-nudge";

const WEEKS = 8;

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: (message: string) => void;
}

export function PlanTab(props: Props) {
  const { state, today } = props;
  const f = useMemo(() => forecast(state, today), [state, today]);
  if (!f) {
    return (
      <>
        <h1 className="font-display text-2xl font-semibold leading-tight">Your plan ended on {shortDay(state.end)}</h1>
        <a href="#setup" className="mt-1 flex h-11 items-center font-medium text-moss underline underline-offset-2">
          Pick a new end date in Setup
        </a>
      </>
    );
  }
  const headline = planHeadline(f, state, today);
  const { lowestBalance, lowestBalanceDate } = f.runway;

  return (
    <>
      <h1 className="font-display text-2xl font-semibold leading-tight [text-wrap:balance]">{headline.title}</h1>
      <p className="mt-1 text-sm text-slate">{headline.note}</p>

      <Card className="mt-4">
        <ForecastChart forecast={f} today={today} />
      </Card>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card>
          <h2 className="text-sm text-slate">How sure</h2>
          <p className="font-display text-3xl font-semibold">{f.sure}%</p>
          <p className="text-sm text-slate">of 300 simulated futures never go below $0</p>
        </Card>
        <Card>
          <h2 className="text-sm text-slate">Tightest day</h2>
          <p className={cn("font-display text-3xl font-semibold", lowestBalance < 0 && "text-clay")}>{balanceText(lowestBalance)}</p>
          <p className="text-sm text-slate">expected on {shortDay(lowestBalanceDate)}</p>
        </Card>
      </div>

      <Heading>What I&apos;ve noticed</Heading>
      <Insights {...props} />
      <Heading>Goals</Heading>
      <Goals {...props} />
      <Heading>Coming up</Heading>
      <p className="mb-2 text-sm text-slate">One-off costs and income, like a concert or a refund.</p>
      <ComingUp {...props} />
      <Heading>Week by week</Heading>
      <p className="mb-2 text-sm text-slate">Spend up to this each week to keep your {money(state.cushion)} cushion.</p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {weekRows(state, today, WEEKS).map((row, i) => (
            <li key={row.label} className="py-2.5">
              <div className={cn("flex justify-between gap-3", i === 0 && "font-semibold")}>
                <span>{row.label}</span>
                <span className="tabular-nums">{row.amount}</span>
              </div>
              {row.events && <p className="break-words text-sm text-slate">{row.events}</p>}
              {row.warning && <p className="text-sm text-clay">{row.warning}</p>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Insights({ state, today, update, say }: Props) {
  const found = useMemo(() => insights(state, today), [state, today]);
  return (
    <Card className="py-1">
      <ul className="divide-y divide-line">
        {found.map(({ text, offer }) => (
          <li key={text} className="break-words py-2.5">
            {text}
            {offer && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Button
                  primary
                  onClick={() => {
                    update((s, day) => saveCategory(s, offer.category, day));
                    say(`Added ${offer.category.name}. It pays itself from now on.`);
                  }}
                >
                  Add it
                </Button>
                <Button onClick={() => update((s) => dismissMonthly(s, offer.key))}>No</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const dateError = (date: string, state: NudgeState, today: string) => {
  const end = planEnd(state, today);
  if (!isDate(date) || date <= today) return "Pick a date after today.";
  return date > end ? `Pick a date by ${shortDay(end)}, when your plan ends.` : null;
};

function Goals({ state, today, update, say }: Props) {
  const blank = { name: "", amount: "", date: "" };
  const [form, setForm] = useState(blank);
  const [tried, setTried] = useState(false);
  const amount = parseMoney(form.amount);
  const wrongDate = dateError(form.date, state, today);

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name || !amount || wrongDate) return setTried(true);
    const goal = { id: newId(), name, amount, date: form.date };
    update((s, day) => addGoal(s, goal, day));
    say(`Setting aside about ${money(setAsidePerWeek(goal, today))} a week for ${name}.`);
    setForm(blank);
    setTried(false);
  };

  return (
    <Card>
      {state.goals.length === 0 ? (
        <p className="text-sm text-slate">Goals lower the most you can spend each week.</p>
      ) : (
        <ul className="divide-y divide-line">
          {state.goals.map((goal) => (
            <li key={goal.id} className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{goal.name}</p>
                <p className="text-sm text-slate">
                  {goal.date <= today ? "Waiting for your answer on This week" : `By ${shortDay(goal.date)} · about ${money(setAsidePerWeek(goal, today))} a week`}
                </p>
              </div>
              <span>{exactMoney(goal.amount)}</span>
              <RemoveButton label={goal.name} onClick={() => update((s, day) => removeFromPlan(s, "goals", goal.id, day))} />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} noValidate className="mt-3 grid grid-cols-2 gap-3">
        <TextField label="Saving for" placeholder="Spring break" value={form.name} error={tried && !form.name.trim() ? "Add a name." : null} onChange={(name) => setForm({ ...form, name })} />
        <TextField label="Goal amount" inputMode="decimal" maxLength={14} placeholder="0" value={form.amount} error={tried && !amount ? AMOUNT_ERROR : null} onChange={(value) => setForm({ ...form, amount: value })} />
        <TextField label="By" type="date" min={addDays(today, 1)} max={planEnd(state, today)} value={form.date} error={tried ? wrongDate : null} onChange={(date) => setForm({ ...form, date })} />
        <Button type="submit" className="mt-6">
          Add goal
        </Button>
      </form>
    </Card>
  );
}

function ComingUp({ state, today, update, say }: Props) {
  const blank = { text: "", amount: "", date: "", direction: "out" as PlannedItem["direction"] };
  const [form, setForm] = useState(blank);
  // Once a field is changed by hand, typing in the sentence leaves it alone.
  const [byHand, setByHand] = useState({ amount: false, date: false, direction: false });
  const [tried, setTried] = useState(false);
  const amount = parseMoney(form.amount);
  const wrongDate = dateError(form.date, state, today);
  const change = (field: "amount" | "date" | "direction", value: string) => {
    setForm({ ...form, [field]: value });
    setByHand({ ...byHand, [field]: true });
  };
  const type = (text: string) => {
    const guess = guessComingUp(text, today);
    setForm({
      text,
      amount: byHand.amount ? form.amount : guess.amount === null ? "" : String(guess.amount),
      date: byHand.date ? form.date : guess.date ?? "",
      direction: byHand.direction ? form.direction : guess.direction,
    });
  };

  const plan: PlannedItem | null =
    amount && !wrongDate ? { id: "preview", name: guessComingUp(form.text, today).name || "Plan", amount, direction: form.direction, date: form.date } : null;
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return setTried(true);
    update((s, day) => addPlan(s, { ...plan, id: newId() }, day));
    say(`Added ${plan.name} to your plan.`);
    setForm(blank);
    setByHand({ amount: false, date: false, direction: false });
    setTried(false);
  };

  return (
    <Card>
      {state.plans.length > 0 && (
        <ul className="mb-3 divide-y divide-line">
          {state.plans.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{item.name}</p>
                <p className="text-sm text-slate">{item.date <= today ? "Waiting for your answer on This week" : shortDay(item.date)}</p>
              </div>
              <span>
                {item.direction === "in" ? "+" : "−"}
                {exactMoney(item.amount)}
              </span>
              <RemoveButton label={item.name} onClick={() => update((s, day) => removeFromPlan(s, "plans", item.id, day))} />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} noValidate>
        <TextField label="What's coming up" placeholder="concert 90 in March" maxLength={60} value={form.text} onChange={type} />
        <fieldset className="mt-3 grid grid-cols-2 gap-3">
          <legend className="sr-only">Spending or money in</legend>
          {(["out", "in"] as const).map((direction) => (
            <label
              key={direction}
              className={cn(
                "flex h-11 cursor-pointer items-center justify-center rounded-md border font-medium focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-moss",
                form.direction === direction ? "border-moss bg-moss text-paper" : "border-moss/50 text-moss"
              )}
            >
              <input type="radio" name="direction" className="sr-only" checked={form.direction === direction} onChange={() => change("direction", direction)} />
              {direction === "out" ? "Spending" : "Money in"}
            </label>
          ))}
        </fieldset>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <TextField label="How much" inputMode="decimal" maxLength={14} placeholder="0" value={form.amount} error={tried && !amount ? AMOUNT_ERROR : null} onChange={(value) => change("amount", value)} />
          <TextField
            label="When"
            type="date"
            min={addDays(today, 1)}
            max={planEnd(state, today)}
            value={form.date}
            error={tried || form.date ? wrongDate : null}
            onChange={(date) => change("date", date)}
          />
        </div>
        <p aria-live="polite" className="mt-3 text-sm">
          {plan && comingUpText(state, plan, today)}
        </p>
        <Button primary type="submit" className="mt-3 w-full">
          Add to plan
        </Button>
      </form>
    </Card>
  );
}
