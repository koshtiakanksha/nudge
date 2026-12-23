export const toCents = (dollars: number) => Math.round(dollars * 100);
export const toDollars = (cents: number) => cents / 100 + 0; // + 0 turns -0 into 0

/** Adds dollar amounts without 0.1 + 0.2 leftovers. */
export const add = (...dollars: number[]) => toDollars(dollars.reduce((sum, d) => sum + toCents(d), 0));

/** "$1,234" or "-$5", in whole dollars. */
export function money(dollars: number): string {
  const whole = Math.round(Math.abs(dollars));
  return `${dollars < 0 && whole > 0 ? "-" : ""}$${whole.toLocaleString("en-US")}`;
}

/** "$5.99", or "$5" when there are no cents. */
export function exactMoney(dollars: number): string {
  const size = Math.abs(dollars);
  const text = size.toLocaleString("en-US", Number.isInteger(size) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${dollars < 0 ? "-" : ""}$${text}`;
}

/** A round number of dollars at or above this one: 1, 2 or 5 followed by zeros. */
export function roundUp(value: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 10)));
  return [1, 2, 5, 10].map((step) => step * size).find((step) => step >= value)!;
}
