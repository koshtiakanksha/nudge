import { cn } from "@/lib/format";
import { add, exactMoney } from "@/lib/nudge/money";

interface Props {
  /** Null if it isn't known. */
  earned: number | null;
  spent: number;
  /** Money in minus what was spent. */
  saved: number | null;
  /** The part of it that goes to Saving categories. */
  aside: number;
  savedLabel?: string;
  /** In Setup these are still a plan. */
  planned?: boolean;
}

/** What became of the money that was saved. */
export function savedNote({ saved, aside, planned }: Pick<Props, "saved" | "aside" | "planned">): string | null {
  const put = planned ? `${exactMoney(aside)} goes into savings` : `${exactMoney(aside)} put into savings`;
  if (saved === null) return aside > 0 ? `${put}.` : null;
  if (saved < 0) return `More ${planned ? "goes out than comes in" : "went out than came in"}${aside > 0 ? `, even before the ${exactMoney(aside)} ${planned ? "for" : "put into"} savings` : ""}.`;
  if (aside <= 0) return null;
  const rest = add(saved, -aside);
  if (rest < 0) return `${put}, ${exactMoney(-rest)} more than ${planned ? "you'd have" : "you had"} left.`;
  return rest === 0 ? `All of it ${planned ? "goes" : "went"} into savings.` : `${put}, ${exactMoney(rest)} ${planned ? "stays" : "left"} in your account.`;
}

/** Money in, spent and saved, for a month or a year. */
export function Figures({ earned, spent, saved, aside, savedLabel = "Saved", planned }: Props) {
  const figures = [["In", earned], ["Spent", spent], [savedLabel, saved]] as const;
  const note = savedNote({ saved, aside, planned });
  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        {figures.map(([label, amount], i) => (
          <div key={label} className={cn("min-w-0", i === 2 && "col-span-2 border-t border-line pt-3")}>
            <dt className="text-sm text-slate">{label}</dt>
            <dd className={cn("break-words font-display text-2xl font-semibold leading-tight", amount !== null && amount < 0 && "text-clay", amount === null && "text-slate")}>
              {amount === null ? "–" : exactMoney(amount)}
            </dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-1 text-sm text-slate">{note}</p>}
    </>
  );
}
