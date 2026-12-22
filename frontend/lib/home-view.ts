/** Display helpers for the home page. The maths lives in runway.ts. */
import { addDays, computeRunway, toDayNumber, type RunwayInputs } from "./runway";
import { formatDay, parseMoney, type StudentForm } from "./student-plan";

/** The next blank to fill in before an answer makes sense, or null if there isn't one. */
export function missingInfo(form: StudentForm): string | null {
  const blank = (text: string) => text.trim() === "";
  const ask = (what: string) => `Add ${what} to see your answer.`;
  if (blank(form.moneyNow)) return ask("how much you have");
  // Without a date we'd have to leave the income out, and the answer would look worse than it is.
  if (form.incomes.some((row) => parseMoney(row.amount) && !row.nextDate)) return ask("the date you next get paid");
  if (blank(form.rent.amount)) return ask("your rent");
  if (blank(form.weeklySpending)) return ask("your weekly spending");
  return null;
}

export const wholeDollars = (amount: number) => `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

// Round the cautious way: money available goes down, shortfalls go up.
export const safeText = (perWeek: number) => `${wholeDollars(Math.floor(perWeek))}/week`;

export function tightestText(balance: number, date: string): string {
  return balance < 0
    ? `You'd be ${wholeDollars(Math.ceil(-balance))} short on ${formatDay(date)}`
    : `${wholeDollars(Math.floor(balance))} on ${formatDay(date)}`;
}

export function ordinal(day: number): string {
  const suffix = day >= 11 && day <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${suffix}`;
}

/** End-of-day balance for each day, taken from computeRunway so the chart can't disagree with the numbers. */
export function balanceSeries(inputs: RunwayInputs): number[] {
  const days = toDayNumber(inputs.endDate) - toDayNumber(inputs.startDate) + 1;
  return Array.from(
    { length: days },
    (_, i) => computeRunway({ ...inputs, endDate: addDays(inputs.startDate, i) }).endingBalance
  );
}

/** Positions as percentages of the chart's width and height, with 0,0 at the top left. */
export function sparkline(series: number[]) {
  const values = series.length === 1 ? [series[0], series[0]] : series;
  const top = Math.max(0, ...values);
  const bottom = Math.min(0, ...values);
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
  const lowest = values.indexOf(Math.min(...values));
  const short = (n: number) => String(Math.round(n * 100) / 100);
  return {
    points: values.map((value, i) => `${short(x(i))},${short(y(value))}`).join(" "),
    zeroY: y(0),
    low: { x: x(lowest), y: y(values[lowest]) },
  };
}

/**
 * Explains a safe-to-spend that's held down by an early tight day, or null.
 *
 * Each day allows (money before spending - cushion) / weeks so far, and the
 * smallest of those is safe-to-spend. If the last day with that smallest
 * value isn't the end date, money must arrive the very next day, and more is
 * affordable from then on.
 */
export function limitNote(inputs: RunwayInputs): string | null {
  const reserve = Math.round((inputs.buffer ?? 0) * 100);
  const spare = balanceSeries({ ...inputs, weeklySpending: 0 }).map((balance) => Math.round(balance * 100) - reserve);
  if (Math.min(...spare) < 0) return null; // bills or the cushion can't be covered at all

  let tight = 0;
  spare.forEach((cents, i) => {
    if (cents * (tight + 1) <= spare[tight] * (i + 1)) tight = i;
  });
  const daysAfter = spare.length - 1 - tight;
  if (daysAfter < 7) return null;

  const incomeDay = addDays(inputs.startDate, tight + 1);
  const safeNow = computeRunway(inputs).safeToSpendPerWeek;
  const safeLater = computeRunway({ ...inputs, startDate: incomeDay, moneyNow: inputs.buffer ?? 0 }).safeToSpendPerWeek;
  if (Math.floor(safeLater) <= Math.floor(safeNow)) return null; // no visible difference

  const nextIncome = inputs.incomeEvents
    .filter((event) => event.amount > 0)
    .map((event) => event.date)
    .sort()[0];
  const income = nextIncome === incomeDay ? "your next income" : `your income on ${formatDay(incomeDay)}`;
  return `Limited by ${formatDay(addDays(incomeDay, -1))}. After ${income}, you can spend more.`;
}

/** "January 8" for the next January 8; adds the year for any other, so a wrong year is easy to spot. */
export function pickedDay(date: string, today: string): string {
  const days = toDayNumber(date) - toDayNumber(today);
  const isNext = days >= 0 && (date.slice(0, 4) === today.slice(0, 4) || date.slice(5) < today.slice(5)) && days < 366;
  return isNext ? formatDay(date) : `${formatDay(date)}, ${Number(date.slice(0, 4))}`;
}
