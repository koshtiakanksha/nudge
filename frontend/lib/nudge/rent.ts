import type { LogItem, NudgeState } from "./state";

const RENT = /\b(rent|mortgage)$/i;
const HOUSING = /\b(rent|mortgage|housing)\b/i;

/** Tells rent from other spending, by its category or its own name. */
export function rentTest(state: NudgeState): (item: Pick<LogItem, "category" | "text">) => boolean {
  const housing = new Set(state.categories.filter((c) => c.type === "spending" && HOUSING.test(c.name)).map((c) => c.id));
  return ({ category, text }) => housing.has(category) || RENT.test(text.trim());
}
