"use client";

import { useState } from "react";
import { matchBank } from "@/lib/nudge/actions";
import { shortDay } from "@/lib/nudge/dates";
import { add, exactMoney } from "@/lib/nudge/money";
import { matchText } from "@/lib/nudge/week-view";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, TextField } from "./ui";

/** Finds what wasn't logged, by comparing with the real balance. */
export function BankMatch({ state, today, update, say }: ListProps) {
  const [bankText, setBankText] = useState("");
  const [cardText, setCardText] = useState("");
  const [tried, setTried] = useState(false);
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
    <>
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
    </>
  );
}
