"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { answerPlanned, canMove, deleteLogItem, editLogItem, logIncome, logPurchase, logUnsorted, matchBank, sortItem, toSort } from "@/lib/nudge/actions";
import { loggable } from "@/lib/nudge/categories";
import { earlier, isDate, shortDay } from "@/lib/nudge/dates";
import { actualPerWeek, budgetPerWeek } from "@/lib/nudge/forecast";
import { categoryUse } from "@/lib/nudge/insights";
import { add, exactMoney, money } from "@/lib/nudge/money";
import { categoryFor, nameToLearn, OLDEST_DAYS, parsePurchase, recognize, UNNAMED, usedBefore, type Purchase } from "@/lib/nudge/quick-add";
import { awaitingAnswer } from "@/lib/nudge/schedule";
import { backupDue, type Category, type LogItem, type NudgeState } from "@/lib/nudge/state";
import { thisWeek } from "@/lib/nudge/week";
import { goEasyText, hero, loggedText, matchText, readAs, reasonFor, recentItems } from "@/lib/nudge/week-view";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { ExportButton } from "./setup-tab";
import { AMOUNT_ERROR, Button, Card, Heading, Meter, PER_TEXT, RemoveButton, SelectField, TextField } from "./ui";
import type { Update } from "./use-nudge";

const RECENT = 8;

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: (message: string) => void;
}

export function WeekTab(props: Props) {
  return (
    <>
      <h1 className="sr-only">This week</h1>
      <LeftToSpend {...props} />
      <PlannedQuestions {...props} />
      <QuickAdd {...props} />
      <ToSort {...props} />
      <BackupReminder {...props} />
      <Heading>Categories</Heading>
      <Categories {...props} />
      <Heading>Match your bank</Heading>
      <BankMatch {...props} />
      <Heading>Recent</Heading>
      <Recent {...props} />
    </>
  );
}

function LeftToSpend({ state, today }: Props) {
  const [open, setOpen] = useState(false);
  const whyId = useId();
  if (state.end < today) {
    return (
      <Card>
        <p className="font-display text-xl font-semibold">Your plan ended on {shortDay(state.end)}</p>
        <a href="#setup" className="mt-1 flex h-11 items-center font-medium text-moss underline underline-offset-2">
          Pick a new end date in Setup
        </a>
      </Card>
    );
  }
  const week = thisWeek(state, today);
  const { label, amount, note, safe, warn } = hero(state, week, today);
  const reason = reasonFor(week, state.end);

  return (
    <section aria-label="Left to spend" className={cn("rounded-lg px-4 pt-4", warn ? "bg-gold text-ink" : "bg-moss text-paper")}>
      <div aria-live="polite">
        <p className="text-sm">{label}</p>
        <p className="font-display text-5xl font-semibold leading-tight">{amount}</p>
      </div>
      <p className="text-sm">{note}</p>
      <p className="mt-2 font-medium">{safe}</p>
      {week.goEasy && <p className={cn("mt-3 rounded-md px-3 py-2 text-sm", warn ? "bg-ink/10" : "bg-paper/15")}>{goEasyText(week.goEasy)}</p>}
      {reason ? (
        <>
          <button type="button" aria-expanded={open} aria-controls={whyId} onClick={() => setOpen(!open)} className="h-11 text-sm underline underline-offset-2">
            How is the maximum worked out?
          </button>
          <div id={whyId} hidden={!open} className="pb-4 text-sm">
            <dl className="space-y-1.5">
              {reason.rows.map((row) => (
                <Line key={row.label} {...row} />
              ))}
              <div className="border-t border-current pt-1.5 font-semibold">
                <Line {...reason.total} />
              </div>
            </dl>
            {reason.notes.map((text) => (
              <p key={text} className="mt-2">
                {text}
              </p>
            ))}
          </div>
        </>
      ) : (
        <div className="h-4" />
      )}
    </section>
  );
}

function Line({ label, amount }: { label: string; amount: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="shrink-0 tabular-nums">{amount}</dd>
    </div>
  );
}

/** Goals and Coming up items whose day has come. Their money is held until answered. */
function PlannedQuestions({ state, today, update, say }: Props) {
  const { goals, plans } = awaitingAnswer(state, today);
  const items = [
    ...goals.map((g) => ({ ...g, list: "goals" as const, moneyIn: false })),
    ...plans.map((p) => ({ ...p, list: "plans" as const, moneyIn: p.direction === "in" })),
  ];
  if (items.length === 0) return null;
  const answer = (item: (typeof items)[number], happened: boolean) => {
    update((s, day) => answerPlanned(s, item.list, item.id, happened, day));
    const amount = exactMoney(item.amount);
    say(!happened ? `Dropped ${item.name} from your plan.` : item.moneyIn ? `Added ${amount} to your balance.` : `Took ${amount} off your balance.`);
  };
  return (
    <>
      {items.map((item) => (
        <Card key={item.id} className="mt-3">
          <p className="font-medium">Did this happen?</p>
          <p className="break-words text-sm text-slate">
            {item.name} · {item.moneyIn ? "+" : ""}
            {exactMoney(item.amount)} · {shortDay(item.date)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Button primary onClick={() => answer(item, true)}>
              Yes
            </Button>
            <Button onClick={() => answer(item, false)}>No</Button>
          </div>
          {!item.moneyIn && <p className="mt-2 text-sm text-slate">Already added it as a purchase? Choose No, so it isn&apos;t counted twice.</p>}
        </Card>
      ))}
    </>
  );
}

function QuickAdd({ state, today, update, say }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Purchase | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const moneyIn = !!asking && asking.amount < 0;
  const before = asking ? usedBefore(state, asking.text) : [];
  const several = !moneyIn && before.length > 1;
  // "venmo" can be for anything, so money in is asked every time. So is a store that goes to several categories.
  const name = asking && !moneyIn ? nameToLearn(state, asking.text) : null;
  const usual = asking && (before[0] ?? categoryFor(state, asking.text));

  const log = (purchase: Purchase, category: string, learn: string | null) => {
    const known = purchase.amount > 0 ? recognize(state, purchase.text) : null;
    update((s, day) => logPurchase(s, purchase, category, day, learn));
    say(loggedText(purchase, state.categories.find((e) => e.id === category)?.name ?? "Other", today) + readAs(known));
    done();
  };
  const extra = (income: Purchase) => {
    update((s, day) => logIncome(s, income, day));
    say(`Added ${exactMoney(-income.amount)} to your balance.`);
    done();
  };
  const done = () => {
    setText("");
    setAsking(null);
    input.current?.focus();
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const purchase = parsePurchase(text, today);
    if ("error" in purchase) {
      setAsking(null);
      return setError(purchase.error);
    }
    setError(null);
    if (purchase.amount > 0 && purchase.text === UNNAMED) {
      update((s, day) => logUnsorted(s, purchase, day));
      say(`${exactMoney(purchase.amount)} saved. Sort it when you like.`);
      return done();
    }
    const category = purchase.amount < 0 || usedBefore(state, purchase.text).length > 1 ? null : categoryFor(state, purchase.text);
    if (category) log(purchase, category, null);
    else setAsking(purchase);
  };

  return (
    <Card className="mt-3">
      <form onSubmit={submit} className="flex gap-2">
        <input
          ref={input}
          aria-label="Add a purchase or money in"
          aria-invalid={!!error}
          aria-describedby={error ? "quick-add-error" : undefined}
          autoComplete="off"
          maxLength={80}
          enterKeyHint="done"
          placeholder="coffee 5 yesterday"
          className={cn("h-11 min-w-0 flex-1 rounded-md border border-line bg-white px-3 text-base placeholder:text-slate/60", error && "border-clay")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
            setAsking(null); // the question was about the old text
          }}
        />
        <Button primary type="submit">
          Add
        </Button>
      </form>
      {!error && !asking && <p className="mt-2 text-sm text-slate">In a hurry? Type just &quot;37&quot; and sort it later. Money back? Try &quot;+25 venmo&quot;.</p>}
      {error && (
        <p id="quick-add-error" role="alert" className="mt-2 text-sm text-clay">
          {error}
        </p>
      )}
      {asking && (
        <div role="group" aria-labelledby="quick-add-question" className="mt-3">
          <p id="quick-add-question" role="status" className="break-words text-sm">
            {moneyIn ? (
              <>
                Which category does <b>+{exactMoney(-asking.amount)}</b> go back in?
              </>
            ) : several ? (
              <>
                Which category is <b>{name}</b> this time?
              </>
            ) : (
              <>
                Which category is <b>{name ?? exactMoney(asking.amount)}</b>?{name && " I'll remember."}
              </>
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {inOrder(loggable(state), usual ? [usual, ...before] : before).map((category) => (
              <Button key={category.id} primary={category.id === usual} className="max-w-full truncate rounded-full" onClick={() => log(asking, category.id, several ? null : name)}>
                {category.name}
              </Button>
            ))}
            {moneyIn && (
              <Button className="rounded-full" onClick={() => extra(asking)}>
                None, it&apos;s extra
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/** The given ones first, then the rest as they were. */
function inOrder(categories: Category[], first: string[]): Category[] {
  const place = (c: Category) => (first.includes(c.id) ? first.indexOf(c.id) : first.length);
  return [...categories].sort((a, b) => place(a) - place(b));
}

/** Purchases typed as just an amount. One tap puts each in its category. */
export function ToSort({ state, today, update, say }: Props) {
  const items = toSort(state);
  if (items.length === 0) return null;
  return (
    <>
      <Heading>To sort ({items.length})</Heading>
      <p className="mb-2 text-sm text-slate">Already counted as spent. Until sorted, they&apos;re under Other.</p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {items.map((item) => {
            const label = `${exactMoney(item.amount)} on ${shortDay(item.date)}`;
            return (
              <li key={item.id} className="py-3">
                <p>
                  <b>{exactMoney(item.amount)}</b> <span className="text-sm text-slate">{item.date === today ? "Today" : shortDay(item.date)}</span>
                </p>
                <div role="group" aria-label={`Category for ${label}`} className="mt-2 flex flex-wrap gap-2">
                  {loggable(state).map((category) => (
                    <Button
                      key={category.id}
                      className="max-w-full truncate rounded-full"
                      onClick={() => {
                        update((s, day) => sortItem(s, item.id, category.id, day));
                        say(loggedText(item, category.name, today));
                      }}
                    >
                      {category.name}
                    </Button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

function BackupReminder({ state, today, update, say }: Props) {
  if (!backupDue(state, today)) return null;
  return (
    <Card className="mt-3">
      <h2 className="font-medium">Time for a backup</h2>
      <p className="mb-3 text-sm text-slate">
        {state.lastBackup ? `Your last one was ${shortDay(state.lastBackup)}.` : "You haven't made one yet."} Your numbers are only in this browser, so keep a copy in case it clears them.
      </p>
      <ExportButton state={state} today={today} update={update} say={say} />
    </Card>
  );
}

function Categories({ state, today }: Props) {
  return (
    <Card className="py-1">
      <ul className="divide-y divide-line">
        {categoryUse(state, today).map(({ category, used, over }) => {
          const saving = category.type === "saving";
          return (
            <li key={category.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-medium">{category.name}</span>
                <span className="shrink-0 text-sm text-slate">
                  {exactMoney(used)} {saving && "saved "}of {exactMoney(category.amount)} /{PER_TEXT[category.per]}
                </span>
              </div>
              <Meter used={used} of={category.amount} over={!saving && over > 0} />
              {over > 0 && !saving && <p className="mt-1 text-sm text-clay">{exactMoney(over)} over</p>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function BankMatch({ state, today, update, say }: Props) {
  const [bankText, setBankText] = useState("");
  const [cardText, setCardText] = useState("");
  const [tried, setTried] = useState(false);
  const pace = actualPerWeek(state, today);
  const hasCard = state.cardOwed !== null;
  const bank = parseMoney(bankText, true);
  const owed = hasCard ? parseMoney(cardText) : null;

  const match = (event: React.FormEvent) => {
    event.preventDefault();
    if (bank === null || (hasCard && owed === null)) return setTried(true);
    say(matchText(matchBank(state, bank, today, owed).unlogged));
    update((s, day) => matchBank(s, bank, day, owed).state);
    setBankText("");
    setCardText("");
    setTried(false);
  };
  return (
    <Card>
      <p className="text-sm text-slate">
        Once a week, type {hasCard ? "what your bank and card show" : "the balance your bank shows"}. Nudge has <b className="font-semibold text-ink">{exactMoney(state.balance)}</b>
        {hasCard && ", your bank minus your card"}. Anything you forgot to log gets counted.
      </p>
      <form onSubmit={match} noValidate className="mt-3 grid grid-cols-2 gap-3">
        <TextField label="Bank balance now" inputMode="decimal" maxLength={14} placeholder="0" value={bankText} error={tried && bank === null ? AMOUNT_ERROR : null} onChange={setBankText} />
        {hasCard && <TextField label="Card owed now" inputMode="decimal" maxLength={14} placeholder="0" value={cardText} error={tried && owed === null ? AMOUNT_ERROR : null} onChange={setCardText} />}
        <Button type="submit" className={hasCard ? "col-span-2" : "mt-6"}>
          Match
        </Button>
      </form>
      {hasCard && bank !== null && owed !== null && (
        <p className="mt-2 text-sm text-slate">
          {exactMoney(bank)} − {exactMoney(owed)} owed = {exactMoney(add(bank, -owed))}
        </p>
      )}
      {state.lastMatch && <p className="mt-2 text-sm text-slate">Last matched {state.lastMatch === today ? "today" : shortDay(state.lastMatch)}.</p>}
      {pace !== null && (
        <p className="mt-2 text-sm text-slate">
          Your pace: {money(pace)} a week, with {money(budgetPerWeek(state))} in your budget.
        </p>
      )}
    </Card>
  );
}

function Recent({ state, today, update, say }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState(RECENT);
  const items = recentItems(state, shown);
  if (items.length === 0) return <Card className="text-sm text-slate">Nothing yet. Try &quot;coffee 5&quot; above.</Card>;
  const categoryOf = (item: LogItem) => state.categories.find((c) => c.id === item.category);
  const label = (item: LogItem) => {
    if (item.unsorted) return "To sort";
    if (item.kind === "planned") return "Planned";
    if (item.kind === "income") return "Extra money";
    const category = categoryOf(item);
    if (item.kind === "bill") return category?.type === "saving" ? "Saved automatically" : "Paid automatically";
    return category?.name ?? "Other";
  };
  return (
    <>
      <p className="mb-2 text-sm text-slate">Tap one to change it, like a bill that wasn&apos;t what you expected.</p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="py-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={editing === item.id}
                  aria-label={`Edit ${item.text}`}
                  onClick={() => setEditing(editing === item.id ? null : item.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{item.text}</span>
                    <span className="block text-sm text-slate">
                      {label(item)} · {shortDay(item.date)}
                    </span>
                  </span>
                  <span className="tabular-nums">{item.amount < 0 ? `+${exactMoney(-item.amount)}` : exactMoney(item.amount)}</span>
                </button>
                <RemoveButton
                  label={item.text}
                  onClick={() => {
                    update((s, day) => deleteLogItem(s, item.id, day));
                    say(`Deleted ${item.text}, ${exactMoney(Math.abs(item.amount))}.`);
                  }}
                />
              </div>
              {editing === item.id && <EditItem item={item} state={state} today={today} update={update} say={say} close={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
        {state.log.length > shown && (
          <button type="button" onClick={() => setShown(shown + RECENT)} className="h-11 w-full border-t border-line text-sm text-moss underline underline-offset-2">
            Show more
          </button>
        )}
      </Card>
    </>
  );
}

export function EditItem({ item, state, today, update, say, close }: Props & { item: LogItem; close: () => void }) {
  const [amount, setAmount] = useState(String(Math.abs(item.amount)));
  const [date, setDate] = useState(item.date);
  const [category, setCategory] = useState(item.category);
  const [tried, setTried] = useState(false);
  const value = parseMoney(amount);
  const first = earlier(item.date, addDays(today, -OLDEST_DAYS));
  const wrongDate = !isDate(date) || date > today ? "Pick today or earlier." : date < first ? `Pick a date from ${shortDay(first)} on.` : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!value || wrongDate) return setTried(true);
    update((s, day) => editLogItem(s, item.id, { amount: item.amount < 0 ? -value : value, date, category }, day));
    const learns = category !== item.category && item.kind !== "match" && item.amount > 0 && nameToLearn(state, item.text);
    say(learns ? "Saved. I'll remember that category." : "Saved.");
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={`Edit ${item.text}`} className="grid grid-cols-2 gap-3 pb-3 pt-1">
      <TextField label="Amount" inputMode="decimal" maxLength={14} value={amount} error={tried && !value ? AMOUNT_ERROR : null} onChange={setAmount} />
      <TextField label="Date" type="date" min={first} max={today} value={date} error={tried ? wrongDate : null} onChange={setDate} />
      {canMove(item) && (
        <div className="col-span-2">
          <SelectField label="Category" value={category} options={Object.fromEntries(state.categories.filter((c) => c.id === item.category || loggable(state).includes(c)).map((c) => [c.id, c.name]))} onChange={setCategory} />
        </div>
      )}
      <Button primary type="submit">
        Save
      </Button>
      <Button onClick={close}>Cancel</Button>
    </form>
  );
}
