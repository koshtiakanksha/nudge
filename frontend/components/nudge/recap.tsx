"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/format";
import { exactMoney } from "@/lib/nudge/money";
import { recap, shortMonth } from "@/lib/nudge/month-view";
import type { NudgeState } from "@/lib/nudge/state";
import { TextButton } from "./ui";

/** Three cards about a month. Swipe, or use the buttons under them. */
export function Recap({ state, month, onClose }: { state: NudgeState; month: string; onClose: () => void }) {
  const cards = recap(state, month);
  const row = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const show = (index: number) => row.current?.scrollTo({ left: index * row.current.clientWidth, behavior: "smooth" });
  return (
    <section aria-label={`${shortMonth(month)} recap`} className="settle mb-8">
      <ul
        ref={row}
        tabIndex={0}
        aria-label="Recap cards"
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-lg bg-moss text-paper [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {cards.map((card) => (
          <li key={card.title} className="w-full shrink-0 snap-center snap-always px-6 py-8">
            <p>{card.title}</p>
            <p className="mt-2 break-words font-display text-5xl leading-tight">{exactMoney(card.amount)}</p>
            <p className="mt-4 text-sm">{card.note}</p>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex items-center justify-between">
        <div className="-ml-2 flex">
          {cards.map((card, i) => (
            <button key={card.title} type="button" aria-label={`Card ${i + 1} of ${cards.length}`} aria-current={at === i || undefined} onClick={() => show(i)} className="flex h-11 w-9 items-center justify-center">
              <span className={cn("h-1 w-5 rounded-full transition-colors", at === i ? "bg-moss" : "bg-line")} />
            </button>
          ))}
        </div>
        <TextButton onClick={onClose}>Close recap</TextButton>
      </div>
    </section>
  );
}
