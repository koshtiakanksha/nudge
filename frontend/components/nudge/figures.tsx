import { cn } from "@/lib/format";
import { add, exactMoney } from "@/lib/nudge/money";

interface Props {
  /** Null if it isn't known. */
  earned: number | null;
  spent: number;
  invested: number;
  /** Money in that isn't spent or invested. */
  saved: number | null;
  /** The part of it that goes into categories under Savings. */
  aside: number;
  savedLabel?: string;
  /** In Setup these are still a plan. */
  planned?: boolean;
}

/** What became of the money that was saved. */
export function savedNote({ saved, aside, planned }: Pick<Props, "saved" | "aside" | "planned">): string | null {
  const put = planned ? `${exactMoney(aside)} set aside` : `${exactMoney(aside)} put aside`;
  if (saved === null) return aside > 0 ? `${put}.` : null;
  if (saved < 0) return `more ${planned ? "goes out than comes in" : "went out than came in"}${aside > 0 ? `, even before the ${put}` : ""}.`;
  if (aside <= 0) return null;
  const rest = add(saved, -aside);
  if (rest < 0) return `${put}, ${exactMoney(-rest)} more than ${planned ? "you'd have" : "you had"} left.`;
  return rest === 0 ? `all of it ${put.replace(/^\S+ /, "")}.` : `${put}, ${exactMoney(rest)} left in your account.`;
}

/** The four sections, for a month or a year. Income is the other three added together. */
export function Figures({ earned, spent, invested, saved, aside, savedLabel = "Savings", planned }: Props) {
  const figures = [["Income", earned], [savedLabel, saved], ["Investments", invested], ["Spending", spent]] as const;
  const note = savedNote({ saved, aside, planned });
  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        {figures.map(([label, amount]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-slate">{label}</dt>
            <dd className={cn("break-words font-display text-2xl font-semibold leading-tight", amount !== null && amount < 0 && "text-clay", amount === null && "text-slate")}>
              {amount === null ? "–" : exactMoney(amount)}
            </dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-3 text-sm text-slate">Savings: {note}</p>}
    </>
  );
}
