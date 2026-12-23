export const toCents = (dollars: number) => Math.round(dollars * 100);
export const toDollars = (cents: number) => cents / 100 + 0; // + 0 turns -0 into 0

/** Adds dollar amounts without 0.1 + 0.2 leftovers. */
export const add = (...dollars: number[]) => toDollars(dollars.reduce((sum, d) => sum + toCents(d), 0));

/** "$1,234" or "-$5", in whole dollars. */
export function money(dollars: number): string {
  const whole = Math.round(Math.abs(dollars));
  return `${dollars < 0 && whole > 0 ? "-" : ""}$${whole.toLocaleString("en-US")}`;
}
