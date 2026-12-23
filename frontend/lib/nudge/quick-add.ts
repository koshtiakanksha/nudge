/** Reads short notes like "walmart 37", "+25 venmo" and "concert 90 in March". */
import { addDays } from "../runway";
import { loggable } from "./categories";
import { isDate, weekday } from "./dates";
import type { NudgeState } from "./state";
import { BUILT_IN, categoryOfKind, squash } from "./stores";

const DAYS = [
  ["mon", "monday"], ["tue", "tues", "tuesday"], ["wed", "weds", "wednesday"], ["thu", "thur", "thurs", "thursday"],
  ["fri", "friday"], ["sat", "saturday"], ["sun", "sunday"],
];
const MONTHS = [
  ["jan", "january"], ["feb", "february"], ["mar", "march"], ["apr", "april"], ["may"], ["jun", "june"], ["jul", "july"],
  ["aug", "august"], ["sep", "sept", "september"], ["oct", "october"], ["nov", "november"], ["dec", "december"],
];
const FILLER = new Set(["on", "at", "for", "in", "by", "last"]);

const NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d{1,7})(?:\.\d{1,2})?|\.\d{1,2}`;
const WHOLE_NUMBER = new RegExp(`^\\$?(${NUMBER})$`);
const STUCK_NUMBER = new RegExp(`^([a-z]+)\\$?(${NUMBER})$`); // "walmart37"
const toNumber = (text: string) => Number(text.replace(/,/g, ""));

const wordsOf = (text: string) =>
  text.toLowerCase().replace(/\$\s+/g, "$").split(/\s+/).map((word) => word.replace(/[.,!?;:]+$/, "")).filter(Boolean);

/** Takes the amount out of the words: one marked with $, or else the last number ("2 coffees 9" is $9). */
function takeAmount(words: string[]): { amount: number; rest: string[] } | null {
  const numbers = words.flatMap((word, i) => (WHOLE_NUMBER.test(word) ? [i] : []));
  const index = numbers.find((i) => words[i].startsWith("$")) ?? numbers[numbers.length - 1];
  if (index !== undefined) {
    const amount = toNumber(words[index].replace("$", ""));
    return amount > 0 ? { amount, rest: words.filter((_, i) => i !== index) } : null;
  }
  for (let i = words.length - 1; i >= 0; i--) {
    const stuck = words[i].match(STUCK_NUMBER);
    if (stuck && toNumber(stuck[2]) > 0) {
      return { amount: toNumber(stuck[2]), rest: words.map((word, at) => (at === i ? stuck[1] : word)) };
    }
  }
  return null;
}

/** Finds "dec 20" or, if allowed, "december" alone. Day numbers count only if an amount is still left over. */
function takeMonth(words: string[], monthAlone: boolean): { month: number; day: number | null; rest: string[] } | null {
  for (let i = 0; i < words.length; i++) {
    const month = MONTHS.findIndex((names) => names.includes(words[i]));
    if (month < 0) continue;
    const day = words[i + 1]?.match(/^(\d{1,2})(?:st|nd|rd|th)?$/);
    const afterDay = [...words.slice(0, i), ...words.slice(i + 2)];
    if (day && Number(day[1]) >= 1 && Number(day[1]) <= 31 && takeAmount(afterDay)) {
      return { month, day: Number(day[1]), rest: afterDay };
    }
    if (monthAlone) return { month, day: null, rest: [...words.slice(0, i), ...words.slice(i + 1)] };
  }
  return null;
}

const dateIn = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

// --- Purchases ----------------------------------------------------------------

export interface Purchase {
  text: string;
  /** Negative for money that came in. */
  amount: number;
  date: string;
}

const PLUS_NUMBER = new RegExp(`^\\+\\$?(${NUMBER})$`); // "+25"
const MONEY_BACK = /^(refund(s|ed)?|reimbursed?|reimbursement|cashback)$/;

export const OLDEST_DAYS = 60;

export function parsePurchase(input: string, today: string): Purchase | { error: string } {
  let words = wordsOf(input.replace(/^\s*\+\s+/, "+"));
  let date = today;
  const plus = words.findIndex((word) => PLUS_NUMBER.test(word));
  const moneyIn = plus >= 0 || words.some((word) => MONEY_BACK.test(word)) || /\bpaid me back\b/.test(words.join(" "));
  // The $ makes it the amount, whatever other numbers there are.
  if (plus >= 0) words[plus] = `$${words[plus].replace(/^\+\$?/, "")}`;

  const found = takeMonth(words, false);
  if (found) {
    const year = Number(today.slice(0, 4));
    const match = [year, year - 1]
      .map((y) => dateIn(y, found.month, found.day!))
      .find((d) => isDate(d) && d <= today && d >= addDays(today, -OLDEST_DAYS));
    if (!match) return { error: `Use a date from the last ${OLDEST_DAYS} days` };
    words = found.rest;
    date = match;
  } else {
    // Only whole words count, so "fries" isn't Friday. A short name can't come first: "sun hat 12" is a hat.
    const at = words.findIndex(
      (word, i) => word === "yesterday" || word === "today" || DAYS.some((names) => names.includes(word) && (i > 0 || word.endsWith("day")))
    );
    if (at >= 0) {
      const word = words[at];
      if (word === "yesterday") date = addDays(today, -1);
      else if (word !== "today") date = addDays(today, -((weekday(today) - DAYS.findIndex((names) => names.includes(word)) + 7) % 7));
      words = words.filter((_, i) => i !== at);
    }
  }

  const taken = takeAmount(words);
  if (!taken) return { error: 'Add an amount, like "walmart 37"' };
  const text = taken.rest.filter((word) => !FILLER.has(word)).join(" ");
  return { text: text || (moneyIn ? "money in" : UNNAMED), amount: moneyIn ? -taken.amount : taken.amount, date };
}

// --- Which category -------------------------------------------------------------

/** The text of a purchase typed as just an amount. */
export const UNNAMED = "purchase";

export interface Known {
  /** The store or word that was recognized. Corrections are remembered under it. */
  name: string;
  /** Null if the user has no category like it. */
  category: string | null;
  /** The spelling was a guess. */
  typo: boolean;
}

/** Names can be up to three words long. Longer ones come first, so "uber eats" isn't Uber. */
function phrases(text: string): { key: string; size: number }[] {
  const words = text.split(" ").filter((word) => squash(word));
  return [3, 2, 1].flatMap((size) => words.slice(size - 1).map((_, i) => ({ key: squash(words.slice(i, i + size).join("")), size })));
}

/** How many typing slips apart two words are: a wrong, missing, extra or swapped letter. */
export function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Short names allow no slips, because too many real words are one letter apart ("boots" and "books"). */
const slipsAllowed = (name: string) => (name.length >= 9 ? 2 : name.length >= 6 ? 1 : 0);

/** The store or word a purchase is about: the user's own first, then the built-in list, then close spellings of either. */
export function recognize(state: NudgeState, text: string): Known | null {
  const usable = new Set(loggable(state).map((c) => c.id));
  const own = new Map(Object.entries(state.learned).filter(([, id]) => usable.has(id)).map(([name, category]) => [squash(name), { name, category }]));
  const builtIn = (key: string): { name: string; category: string | null } | undefined => {
    const store = BUILT_IN.get(key);
    // A correction to one spelling of a store counts for the others.
    return store && { name: store.name, category: own.get(squash(store.name))?.category ?? categoryOfKind(state, store.kind) };
  };

  const typed = phrases(text);
  const mine = typed.find(({ key }) => own.has(key));
  const listed = typed.find(({ key }) => BUILT_IN.has(key));
  // What was learned for Uber doesn't apply to Uber Eats, which is a store of its own.
  const store = mine && BUILT_IN.get(mine.key);
  const otherStore = store && listed && listed.size > mine.size && BUILT_IN.get(listed.key)!.name !== store.name;
  if (mine && !otherStore) return { ...own.get(mine.key)!, typo: false };
  if (listed) return { ...builtIn(listed.key)!, typo: false };

  let best: { known: { name: string; category: string | null }; off: number } | null = null;
  let unsure = false;
  const consider = (name: string, find: () => { name: string; category: string | null }) => {
    const allowed = slipsAllowed(name);
    if (allowed === 0) return;
    for (const { key } of typed) {
      if (key[0] !== name[0] || Math.abs(key.length - name.length) > allowed) continue;
      const off = slips(key, name);
      if (off > allowed || (best && off > best.off)) continue;
      const known = find();
      if (!best || off < best.off) {
        best = { known, off };
        unsure = false;
      } else if (known.category !== best.known.category) {
        unsure = true;
      }
    }
  };
  own.forEach((known, key) => consider(key, () => known));
  BUILT_IN.forEach((_, key) => own.has(key) || consider(key, () => builtIn(key)!));
  const guess = best as { known: { name: string; category: string | null } } | null; // set inside the function above
  return guess && !unsure ? { ...guess.known, typo: true } : null;
}

/** The category this belongs in, or null if it has to be asked. */
export const categoryFor = (state: NudgeState, text: string) => recognize(state, text)?.category ?? null;

/** The name to remember a category for: the store if it's known, or else the first word. Null when there's nothing worth remembering. */
export function nameToLearn(state: NudgeState, text: string): string | null {
  if (text === UNNAMED) return null;
  const first = text.split(" ").find((word) => /[a-z]/i.test(word)) ?? "";
  return recognize(state, text)?.name ?? (first.toLowerCase().replace(/[^a-z0-9-]/g, "") || null);
}

/** Remembers a category for a name, replacing other spellings of it. */
export function learn(learned: NudgeState["learned"], name: string, category: string): NudgeState["learned"] {
  const others = Object.entries(learned).filter(([word]) => squash(word) !== squash(name));
  return { ...Object.fromEntries(others), [name]: category };
}

/** The categories this store has gone to before, most often first. More than one means it's worth asking. */
export function usedBefore(state: NudgeState, text: string): string[] {
  const name = nameToLearn(state, text);
  if (!name) return [];
  const usable = new Set(loggable(state).map((c) => c.id));
  const names = new Map<string, string | null>(); // the same few texts come up again and again
  const nameOf = (other: string) => {
    if (!names.has(other)) names.set(other, nameToLearn(state, other));
    return names.get(other);
  };
  const times = new Map<string, number>();
  for (const item of state.log) {
    if (item.amount <= 0 || (item.kind !== undefined && item.kind !== "saving") || !usable.has(item.category) || nameOf(item.text) !== name) continue;
    times.set(item.category, (times.get(item.category) ?? 0) + 1);
  }
  return Array.from(times).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

// --- Coming up ------------------------------------------------------------------

export interface ComingUpGuess {
  name: string;
  amount: number | null;
  date: string | null;
  direction: "in" | "out";
}

/** Fills in the Coming up form. Everything here is a guess the user can change. */
export function guessComingUp(input: string, today: string): ComingUpGuess {
  const words = wordsOf(input);
  const text = words.join(" ");
  const moneyIn = /\b(got|earn|earned|refund|bonus|sell|sold|job|paid me|gift from)\b/.test(text);

  const found = takeMonth(words, true);
  let date: string | null = null;
  if (found) {
    const year = Number(today.slice(0, 4));
    const lastDay = (y: number) => new Date(Date.UTC(y, found.month + 1, 0)).getUTCDate();
    const inYear = (y: number) => dateIn(y, found.month, Math.min(found.day ?? 15, lastDay(y)));
    // "In December" on December 22 still means this December.
    const thisMonth = found.day === null && found.month === Number(today.slice(5, 7)) - 1;
    date = inYear(year);
    if (date < today) date = thisMonth ? dateIn(year, found.month, lastDay(year)) : inYear(year + 1);
  }
  const left = found ? found.rest : words;
  const taken = takeAmount(left);
  const name = (taken?.rest ?? left).filter((word) => !FILLER.has(word)).join(" ");
  return { name: name.charAt(0).toUpperCase() + name.slice(1), amount: taken?.amount ?? null, date, direction: moneyIn ? "in" : "out" };
}
