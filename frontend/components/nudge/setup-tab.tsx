"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { addEnvelope, addRepeating, bankMoney, editPlan, finishSetup, removeEnvelope, removeFromPlan, setBankMoney, setCardOwed, setEnvelopeLimit } from "@/lib/nudge/actions";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { saveFile } from "@/lib/nudge/device";
import { exactMoney } from "@/lib/nudge/money";
import { makeRepeating } from "@/lib/nudge/schedule";
import { blankState, exportBackup, importBackup, newId, OTHER, type Frequency, type NudgeState, type RepeatingItem } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { HomeScreenGuide } from "./home-screen-guide";
import { AMOUNT_ERROR, Button, Card, Heading, RemoveButton, SavedAmount, SelectField, TextField } from "./ui";
import type { Update } from "./use-nudge";

const FREQUENCY: Record<Frequency, string> = { monthly: "Monthly", biweekly: "Every 2 weeks", weekly: "Weekly" };
const MAX_DAYS = 731;

interface Props {
  state: NudgeState;
  today: string;
  canSave: boolean;
  update: Update;
  replace: (state: NudgeState) => void;
  say: (message: string) => void;
  onDone: () => void;
}

export function SetupTab({ state, today, canSave, update, replace, say, onDone }: Props) {
  // $0 is a real balance, so blank only means "not entered yet".
  const [balanceEntered, setBalanceEntered] = useState(false);
  const [balanceMissing, setBalanceMissing] = useState(false);
  const entered = balanceEntered || state.setupDone || bankMoney(state) !== 0;
  const hasData = entered || state.incomes.length + state.bills.length > 0;

  const finish = () => {
    if (!entered) return setBalanceMissing(true);
    update(finishSetup);
    onDone();
  };

  return (
    <>
      <h1 className="font-display text-2xl font-semibold leading-tight">{state.setupDone ? "Setup" : "Set up once"}</h1>
      <p className="mt-1 text-sm text-slate">Income and bills fill themselves in after this. No bank login.</p>
      {!state.setupDone && <HomeScreenGuide hasNumbers={hasData} />}

      <Card className="mt-4 grid grid-cols-2 gap-3">
        <SavedAmount
          label="Money in bank now"
          value={entered ? bankMoney(state) : null}
          allowNegative
          onSave={(bank) => {
            setBalanceEntered(true);
            setBalanceMissing(false);
            update((s, day) => setBankMoney(s, bank, day));
          }}
        />
        <EndDate state={state} today={today} update={update} />
        <SavedAmount label="Cushion to keep" value={state.cushion} onSave={(cushion) => update((s, day) => editPlan(s, { cushion }, day))} />
        <SavedAmount
          label="Card owed (optional)"
          value={state.cardOwed}
          onSave={(owed) => update((s, day) => setCardOwed(s, owed, day))}
          onClear={() => update((s, day) => setCardOwed(s, null, day))}
        />
        {state.cardOwed !== null && (
          <p className="col-span-2 text-sm text-slate">
            Your credit card balance counts as already spent, so {exactMoney(state.balance)} is yours to plan with. Don&apos;t add card payments as a bill, or they count twice.
          </p>
        )}
      </Card>

      <Heading>Money coming in</Heading>
      <RepeatingList items={state.incomes} empty="None yet. Add your paycheck or stipend below." onRemove={(id) => update((s, day) => removeFromPlan(s, "incomes", id, day))} />

      <Heading>Bills that repeat</Heading>
      <RepeatingList items={state.bills} empty="None yet. Add rent, phone and subscriptions below." onRemove={(id) => update((s, day) => removeFromPlan(s, "bills", id, day))} />

      <AddRepeating today={today} update={update} say={say} />

      <Heading>Envelopes</Heading>
      <p className="mb-2 text-sm text-slate">Limits for everyday spending. Rent and bills go above.</p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {state.envelopes.map((envelope) => (
            <li key={envelope.id} className="flex items-center gap-1.5 py-2">
              <span className="min-w-0 flex-1 break-words font-medium">{envelope.name}</span>
              <span className="text-slate">$</span>
              <div className="w-16 sm:w-20">
                <SavedAmount label={`${envelope.name} limit`} hideLabel value={envelope.limit} onSave={(limit) => update((s) => setEnvelopeLimit(s, envelope.id, limit))} />
              </div>
              <span className="w-12 text-sm text-slate">/{envelope.per}</span>
              {envelope.id === OTHER ? (
                <span className="-mr-3 w-11 shrink-0" />
              ) : (
                <RemoveButton
                  label={envelope.name}
                  onClick={() => {
                    update((s) => removeEnvelope(s, envelope.id));
                    say(`Removed ${envelope.name}. Its purchases move to Other.`);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </Card>
      <AddEnvelope update={update} />

      {!state.setupDone && (
        <>
          <Button primary className="mt-6 w-full" onClick={finish}>
            Done, show my week
          </Button>
          {balanceMissing && !entered && (
            <p role="alert" className="mt-2 text-sm text-clay">
              Add the money in your bank first.
            </p>
          )}
        </>
      )}

      {state.setupDone && (
        <div className="mt-6">
          <HomeScreenGuide hasNumbers />
        </div>
      )}

      <Heading>Backup</Heading>
      <Card>
        <p className="text-sm text-slate">
          {canSave
            ? "Everything is saved in this browser only, and a browser can clear it. Export a file now and then, or to move to another device."
            : "This browser isn't letting us save, so export a file before you leave."}
        </p>
        {state.lastBackup && <p className="mt-2 text-sm text-slate">Last exported {state.lastBackup === today ? "today" : shortDay(state.lastBackup)}.</p>}
        <div className="mt-3 grid grid-cols-2 items-start gap-3">
          <ExportButton state={state} today={today} update={update} say={say} />
          <ImportButton hasData={hasData} replace={replace} say={say} />
        </div>
      </Card>

      <button
        type="button"
        className="mt-3 h-11 text-sm text-slate underline underline-offset-2 hover:text-clay"
        onClick={() => {
          if (!window.confirm("Delete everything and start over? This can't be undone.")) return;
          setBalanceEntered(false);
          replace(blankState(today));
          window.scrollTo(0, 0);
        }}
      >
        Start over (deletes everything)
      </button>

      <p className="mt-3 border-t border-line pt-2 text-sm text-slate">
        Looking for the earlier version with accounts?{" "}
        <Link href="/login" className="inline-flex h-11 items-center text-moss underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </>
  );
}

function EndDate({ state, today, update }: { state: NudgeState; today: string; update: Update }) {
  const [text, setText] = useState(state.end);
  useEffect(() => setText(state.end), [state.end]);
  const last = addDays(today, MAX_DAYS);
  const problem = (date: string) =>
    !isDate(date) ? "Pick a date." : date < today ? "That date has passed. Pick a new one." : date > last ? "Pick a date within two years." : null;
  return (
    <TextField
      label="Plan until"
      type="date"
      min={today}
      max={last}
      value={text}
      error={problem(text)}
      onChange={(end) => {
        setText(end);
        if (!problem(end)) update((s, day) => editPlan(s, { end }, day));
      }}
    />
  );
}

function RepeatingList({ items, empty, onRemove }: { items: RepeatingItem[]; empty: string; onRemove: (id: string) => void }) {
  if (items.length === 0) return <Card className="text-sm text-slate">{empty}</Card>;
  return (
    <Card className="py-1">
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-1">
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{item.name}</p>
              <p className="text-sm text-slate">
                {FREQUENCY[item.frequency]} · next {shortDay(item.next)}
              </p>
            </div>
            <span>{exactMoney(item.amount)}</span>
            <RemoveButton label={item.name} onClick={() => onRemove(item.id)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AddRepeating({ today, update, say }: { today: string; update: Update; say: (message: string) => void }) {
  const blank = { name: "", amount: "", list: "bills" as "bills" | "incomes", frequency: "monthly" as Frequency, next: "" };
  const [form, setForm] = useState(blank);
  const [tried, setTried] = useState(false);
  const amount = parseMoney(form.amount);
  const errors = {
    name: form.name.trim() ? null : "Add a name.",
    amount: amount ? null : AMOUNT_ERROR,
    next: isDate(form.next) && form.next > today && form.next <= addDays(today, MAX_DAYS) ? null : "Pick the next date, after today.",
  };
  const show = (error: string | null) => (tried ? error : null);

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!amount || errors.name || errors.next) return setTried(true);
    const name = form.name.trim();
    update((s, day) => addRepeating(s, form.list, makeRepeating(newId(), name, amount, form.frequency, form.next), day));
    say(`Added ${name}. It fills itself in from now on.`);
    setForm(blank);
    setTried(false);
  };

  return (
    <Card className="mt-3">
      <form onSubmit={add} noValidate>
        <h3 className="font-medium">Add income or a bill</h3>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <SelectField label="Type" value={form.list} options={{ bills: "Bill", incomes: "Income" }} onChange={(list) => setForm({ ...form, list })} />
          <TextField label="Name" placeholder={form.list === "bills" ? "Rent" : "Paycheck"} value={form.name} error={show(errors.name)} onChange={(name) => setForm({ ...form, name })} />
          <TextField label="Amount" inputMode="decimal" maxLength={14} placeholder="0" value={form.amount} error={show(errors.amount)} onChange={(value) => setForm({ ...form, amount: value })} />
          <SelectField label="How often" value={form.frequency} options={FREQUENCY} onChange={(frequency) => setForm({ ...form, frequency })} />
          <TextField label="Next date" type="date" min={addDays(today, 1)} max={addDays(today, MAX_DAYS)} value={form.next} error={show(errors.next)} onChange={(next) => setForm({ ...form, next })} />
          <Button type="submit" className="mt-6">
            Add
          </Button>
        </div>
      </form>
    </Card>
  );
}

function AddEnvelope({ update }: { update: Update }) {
  const blank = { name: "", limit: "", per: "week" as "week" | "month" };
  const [form, setForm] = useState(blank);
  const [tried, setTried] = useState(false);
  const limit = parseMoney(form.limit);

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name || limit === null) return setTried(true);
    update((s) => addEnvelope(s, { id: newId(), name, limit, per: form.per }));
    setForm(blank);
    setTried(false);
  };

  return (
    <Card className="mt-3">
      <form onSubmit={add} noValidate>
        <h3 className="font-medium">Add an envelope</h3>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <TextField label="Name" placeholder="Transport" value={form.name} error={tried && !form.name.trim() ? "Add a name." : null} onChange={(name) => setForm({ ...form, name })} />
          <TextField label="Limit" inputMode="decimal" maxLength={14} placeholder="0" value={form.limit} error={tried && limit === null ? AMOUNT_ERROR : null} onChange={(value) => setForm({ ...form, limit: value })} />
          <SelectField label="Per" value={form.per} options={{ week: "Week", month: "Month" }} onChange={(per) => setForm({ ...form, per })} />
          <Button type="submit" className="mt-6">
            Add
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Also used on its own when saved data can't be read. */
export function ImportButton({ hasData, replace, say }: { hasData: boolean; replace: (state: NudgeState) => void; say: (message: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so choosing the same file again still works
    if (!file) return;
    let result: ReturnType<typeof importBackup>;
    try {
      result = importBackup(await file.text());
    } catch {
      result = { error: "That file couldn't be opened." };
    }
    if ("error" in result) return setError(result.error);
    setError(null);
    if (hasData && !window.confirm("Replace everything here with this backup?")) return;
    say("Backup restored.");
    replace(result.state); // last, so a "Filled in" message about missed days wins
  };

  return (
    <div>
      <input ref={picker} type="file" accept=".json,application/json" className="hidden" aria-label="Backup file" onChange={read} />
      <Button className="w-full" onClick={() => picker.current?.click()}>
        Import
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-clay">
          {error}
        </p>
      )}
    </div>
  );
}

/** Also used by the reminder on This week. */
export function ExportButton({ state, today, update, say, primary }: { state: NudgeState; today: string; update: Update; say: (message: string) => void; primary?: boolean }) {
  const save = async () => {
    const { fileName, text } = exportBackup(state, today);
    if (!(await saveFile(fileName, text))) return;
    update((s, day) => ({ ...s, lastBackup: day }));
    say(`Exported ${fileName}`);
  };
  return (
    <Button primary={primary} className="w-full" onClick={save}>
      Export
    </Button>
  );
}
