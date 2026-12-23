/** Reads short notes like "walmart 37", "+25 venmo" and "concert 90 in March". */
import { addDays } from "../runway";
import { loggable } from "./categories";
import { isDate, weekday } from "./dates";
import type { NudgeState } from "./state";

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
  return { text: text || (moneyIn ? "money in" : "purchase"), amount: moneyIn ? -taken.amount : taken.amount, date };
}

const cleanWord = (word: string) => word.toLowerCase().replace(/[^a-z0-9-]/g, "");

/** The first word with a remembered category. */
function knownWord(state: NudgeState, text: string): { word: string; category: string } | null {
  for (const word of text.split(" ").map(cleanWord)) {
    // An own-property check, because every object has a "constructor".
    const id = Object.prototype.hasOwnProperty.call(state.learned, word) ? state.learned[word] : null;
    if (id && loggable(state).some((c) => c.id === id)) return { word, category: id };
  }
  return null;
}

/** The category this belongs in, or null if it has to be asked. */
export const categoryFor = (state: NudgeState, text: string) => knownWord(state, text)?.category ?? null;

/** The word to change when a category is corrected: the one that chose it, or else the first. */
export const wordToCorrect = (state: NudgeState, text: string) => knownWord(state, text)?.word ?? wordToLearn(text);

/** The word to remember an answer for, or null when there's nothing worth remembering. */
export function wordToLearn(text: string): string | null {
  const word = cleanWord(text.split(" ")[0]);
  return word && text !== "purchase" ? word : null;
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
