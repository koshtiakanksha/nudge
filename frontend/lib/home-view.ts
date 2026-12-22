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
