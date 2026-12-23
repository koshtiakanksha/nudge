"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/format";
import { addMonths, deletePastMonth, firstMonth, monthName, monthOf, monthsToAdd, monthSpending, monthView, savePastMonth, yearView, type CategoryMonth } from "@/lib/nudge/history";
import { exactMoney, money } from "@/lib/nudge/money";
import { OTHER, type NudgeState } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import { Figures } from "./figures";
import { ItemList } from "./item-list";
import { AMOUNT_ERROR, Button, Card, Heading, Meter, SelectField, TextField, TYPES } from "./ui";
import type { Say, Update } from "./use-nudge";
import { YearChart } from "./year-chart";

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
}

export function HistoryTab(props: Props) {
  const { state, today, update, say } = props;
  const now = monthOf(today);
  const [month, setMonth] = useState(now);
  const [view, setView] = useState<"month" | "year">("month");
  const first = firstMonth(state, today);
  /** The month being typed in, or null when the form is closed. */
  const [typing, setTyping] = useState<string | null>(null);
  const toAdd = monthsToAdd(state, today);

  if (typing) {
    return (
      <PastMonthForm
        {...props}
        first={typing}
        onClose={(saved) => {
          if (saved) setMonth(saved);
          setTyping(null);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  return (
    <>
      <h1 className="font-display text-2xl font-semibold leading-tight">History</h1>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(["month", "year"] as const).map((option) => (
          <Button key={option} primary={view === option} aria-pressed={view === option} onClick={() => setView(option)}>
            {option === "month" ? "Month" : "Year"}
          </Button>
        ))}
      </div>
      {view === "year" ? (
        <Year
          state={state}
          today={today}
          year={month.slice(0, 4)}
          first={first}
          move={(by) => setMonth(clampMonth(addMonths(month, by * 12), first, now))}
          onOpen={(opened) => {
            setMonth(opened);
            setView("month");
          }}
        />
      ) : (
        <>
          <Arrows label={monthName(month)} back={month > first} next={month < now} move={(by) => setMonth(addMonths(month, by))} />
          <Month
            state={state}
            month={month}
            current={month === now}
            onType={toAdd.includes(month) || monthSpending(state, month).source === "typed" ? () => setTyping(month) : null}
            onDelete={() => {
              update((s) => deletePastMonth(s, month));
              say(`Deleted the totals for ${monthName(month)}.`, true);
            }}
          />
          {state.log.some((l) => monthOf(l.date) === month) && (
            <>
              <Heading>Logged in {monthName(month)}</Heading>
              {monthSpending(state, month).source === "typed" && <p className="mb-2 text-sm text-slate">The totals you typed are used instead of these.</p>}
              <ItemList key={month} {...props} month={month} />
            </>
          )}
        </>
      )}
      {toAdd.length > 0 && (
        <Button className="mt-6 w-full" onClick={() => setTyping(toAdd[0])}>
          Add a past month
        </Button>
      )}
    </>
  );
}

const clampMonth = (month: string, first: string, last: string) => (month < first ? first : month > last ? last : month);

interface YearProps {
  state: NudgeState;
  today: string;
  year: string;
  first: string;
  move: (by: 1 | -1) => void;
  onOpen: (month: string) => void;
}

export function Year({ state, today, year, first, move, onOpen }: YearProps) {
  const view = yearView(state, year, today);
  const { stats } = view;
  const row = "flex items-baseline justify-between gap-3 py-2.5";
  return (
    <>
      <Arrows label={year} back={year > first.slice(0, 4)} next={year < today.slice(0, 4)} move={move} />
      <Card className="mb-3">
        <Figures {...view.totals} />
        {view.totals.withoutIncome > 0 && (
          <p className="mt-2 text-sm text-slate">
            {view.totals.withoutIncome} {view.totals.withoutIncome === 1 ? "month has" : "months have"} no income added, so Savings leaves {view.totals.withoutIncome === 1 ? "it" : "them"} out.
          </p>
        )}
      </Card>
      <Card>
        <YearChart view={view} onOpen={onOpen} />
      </Card>
      <Card className="mt-3 py-1">
        {stats ? (
          <dl className="divide-y divide-line">
            <div className={row}>
              <dt>
                Average spending <span className="text-sm text-slate">{stats.count} finished {stats.count === 1 ? "month" : "months"}</span>
              </dt>
              <dd className="font-semibold tabular-nums">{money(stats.averageSpent)}</dd>
            </div>
            <div className={row}>
              <dt>Average savings</dt>
              <dd className="font-semibold tabular-nums">{stats.averageSaved === null ? "–" : money(stats.averageSaved)}</dd>
            </div>
            {stats.averageInvested > 0 && (
              <div className={row}>
                <dt>Average investments</dt>
                <dd className="font-semibold tabular-nums">{money(stats.averageInvested)}</dd>
              </div>
            )}
            <div className={row}>
              <dt>
                Most spent <span className="text-sm text-slate">{monthName(stats.biggest.month)}</span>
              </dt>
              <dd className="tabular-nums">{money(stats.biggest.spent)}</dd>
            </div>
            <div className={row}>
              <dt>
                Least spent <span className="text-sm text-slate">{monthName(stats.smallest.month)}</span>
              </dt>
              <dd className="tabular-nums">{money(stats.smallest.spent)}</dd>
            </div>
          </dl>
        ) : (
          <p className="py-2.5 text-sm text-slate">The average shows up once a month is finished, or you add a past one.</p>
        )}
      </Card>
    </>
  );
}

function Arrows({ label, back, next, move }: { label: string; back: boolean; next: boolean; move: (by: 1 | -1) => void }) {
  const arrow = "flex h-11 w-11 items-center justify-center rounded-md text-moss hover:bg-moss/5 disabled:text-line";
  return (
    <div className="my-2 flex items-center justify-between">
      <button type="button" aria-label="Earlier" disabled={!back} onClick={() => move(-1)} className={cn(arrow, "-ml-3")}>
        <ChevronLeft size={24} />
      </button>
      <h2 aria-live="polite" className="font-display text-lg font-semibold">
        {label}
      </h2>
      <button type="button" aria-label="Later" disabled={!next} onClick={() => move(1)} className={cn(arrow, "-mr-3")}>
        <ChevronRight size={24} />
      </button>
    </div>
  );
}

interface MonthProps {
  state: NudgeState;
  month: string;
  current: boolean;
  /** Null for the current month, which only comes from the log. */
  onType: (() => void) | null;
  onDelete: () => void;
}

export function Month({ state, month, current, onType, onDelete }: MonthProps) {
  const view = monthView(state, month);
  if (!view.source) {
    return (
      <Card>
        <p className="text-sm text-slate">{current ? "Nothing logged yet this month." : `Nothing for ${monthName(month)}.`}</p>
        {onType && (
          <Button className="mt-3 w-full" onClick={onType}>
            Type in its totals
          </Button>
        )}
      </Card>
    );
  }
  return (
    <>
      <Card>
        <Figures {...view} savedLabel={current ? "Savings so far" : undefined} />
        {view.earned === null && <p className="mt-2 text-sm text-slate">No income added for this month. Tap Edit totals to add it.</p>}
        {view.income.length > 0 && (
          <Section title="Income">
            <Amounts rows={view.income} />
          </Section>
        )}
        {view.saving.length > 0 && (
          <Section title="Savings">
            <Rows rows={view.saving} aside />
          </Section>
        )}
        {view.investing.length > 0 && (
          <Section title="Investments">
            <Rows rows={view.investing} aside />
          </Section>
        )}
        <Section title="Spending">
          <Rows rows={view.spending} />
          {view.goals > 0 && <Amounts rows={[{ id: "goals", name: "Goals", amount: view.goals }]} />}
        </Section>
        <p className="mt-3 text-sm text-slate">Compared with today&apos;s amounts. Weekly ones are shown as a month&apos;s worth.</p>
      </Card>

      {view.repeats.length > 0 && (
        <>
          <Heading>Top repeat purchases</Heading>
          <Card className="py-1">
            <ul className="divide-y divide-line">
              {view.repeats.map(({ name, times, total }) => (
                <li key={name} className="flex items-baseline justify-between gap-3 py-2.5">
                  <span className="min-w-0 break-words">
                    {name} <span className="text-sm text-slate">{times} times</span>
                  </span>
                  <span className="tabular-nums">{exactMoney(total)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {view.source === "typed" && onType ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Button onClick={onType}>Edit totals</Button>
          <Button onClick={onDelete}>Delete</Button>
        </div>
      ) : (
        onType && (
          <button type="button" onClick={onType} className="mt-1 h-11 text-sm text-moss underline underline-offset-2">
            Missing purchases? Type in the month&apos;s totals
          </button>
        )
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h3 className="mt-4 border-t border-line pt-3 text-sm text-slate">{title}</h3>
      {children}
    </>
  );
}

function Amounts({ rows }: { rows: { id: string; name: string; amount: number }[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ id, name, amount }) => (
        <li key={id} className="flex items-baseline justify-between gap-3 py-2">
          <span className="min-w-0 break-words font-medium">{name}</span>
          <span className="shrink-0 text-sm text-slate">{exactMoney(amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function Rows({ rows, aside = false }: { rows: CategoryMonth[]; aside?: boolean }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {rows.map(({ category, used, planned, over }) => (
        <li key={category.id} className="py-3 last:pb-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words font-medium">{category.name}</span>
            <span className="shrink-0 text-sm text-slate">
              {exactMoney(used)} of {money(planned)}
            </span>
          </div>
          <Meter used={used} of={planned} over={!aside && over > 0} />
          {over > 0 && <p className={cn("mt-1 text-sm", aside ? "text-moss" : "text-clay")}>{exactMoney(over)} {aside ? "more than planned" : "over"}</p>}
        </li>
      ))}
    </ul>
  );
}

/** One total per category. Starts from what's already known about the month. */
export function PastMonthForm({ state, today, update, say, first, onClose }: Props & { first: string; onClose: (saved: string | null) => void }) {
  const editing = state.history.some((past) => past.month === first);
  // Income and categories can share an id ("other"), so each field has its own key.
  const known = (month: string): Record<string, string> => {
    const { byCategory, byIncome } = monthSpending(state, month);
    const texts = (kind: string, totals: Record<string, number>) => Object.entries(totals).map(([id, total]) => [`${kind}:${id}`, total > 0 ? String(total) : ""]);
    return Object.fromEntries([...texts("in", byIncome), ...texts("out", byCategory)]);
  };
  const [month, setMonth] = useState(first);
  const [text, setText] = useState<Record<string, string>>(() => known(first));
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const amount = (key: string) => (text[key]?.trim() ? parseMoney(text[key]) : 0);
  const start = monthSpending(state, month);
  const incomes = [...state.incomes.filter((i) => (!i.removed && i.frequency !== "once") || start.byIncome[i.id]), { id: OTHER, name: "Other income" }];
  const categories = state.categories.filter((c) => (!c.removed && c.per !== "once") || start.byCategory[c.id]);
  const keys = [...incomes.map((i) => `in:${i.id}`), ...categories.map((c) => `out:${c.id}`)];
  const empty = keys.every((key) => amount(key) === 0);
  /** What was typed. A known amount that was cleared is saved as 0. */
  const totals = (kind: string, ids: { id: string }[], before: Record<string, number>) =>
    Object.fromEntries(ids.map(({ id }) => [id, amount(`${kind}:${id}`) ?? 0] as const).filter(([id, value]) => value || before[id]));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (empty || keys.some((key) => amount(key) === null)) return setTried(true);
    const income = totals("in", incomes, start.byIncome);
    update((s) => savePastMonth(s, month, totals("out", categories, start.byCategory), Object.keys(income).length > 0 ? income : undefined));
    say(`Saved ${monthName(month)}.`);
    onClose(month);
  };

  const field = (key: string, label: string) => (
    <TextField
      key={key}
      label={label}
      inputMode="decimal"
      maxLength={14}
      placeholder="0"
      value={text[key] ?? ""}
      error={tried && amount(key) === null ? AMOUNT_ERROR : null}
      onChange={(value) => {
        setText({ ...text, [key]: value });
        setTouched(true);
      }}
    />
  );

  return (
    <>
      <h1 className="font-display text-2xl font-semibold leading-tight">{editing ? `Edit ${monthName(month)}` : "Add a past month"}</h1>
      <p className="mt-1 text-sm text-slate">One total for each. This is only for looking back, so it doesn&apos;t change your balance or this week.</p>
      <Card className="mt-4">
        <form onSubmit={save} noValidate>
          {!editing && (
            <div className="mb-3">
              <SelectField
                label="Month"
                value={month}
                options={Object.fromEntries(monthsToAdd(state, today).map((m) => [m, monthName(m)]))}
                onChange={(next) => {
                  setMonth(next);
                  if (!touched) setText(known(next));
                }}
              />
            </div>
          )}
          <h2 className="mb-2 font-medium">Income</h2>
          <div className="grid grid-cols-2 gap-3">{incomes.map(({ id, name }) => field(`in:${id}`, name))}</div>
          {TYPES.map(({ type, title }) => {
            const own = categories.filter((c) => c.type === type);
            return (
              own.length > 0 && (
                <div key={type}>
                  <h2 className="mb-2 mt-4 font-medium">{title}</h2>
                  <div className="grid grid-cols-2 gap-3">{own.map(({ id, name }) => field(`out:${id}`, name))}</div>
                </div>
              )
            );
          })}
          {tried && empty && (
            <p role="alert" className="mt-2 text-sm text-clay">
              Add at least one amount.
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Button primary type="submit">
              Save
            </Button>
            <Button onClick={() => onClose(null)}>Cancel</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
