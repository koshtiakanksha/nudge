"use client";

import { useState } from "react";
import type { Forecast } from "@/lib/nudge/forecast";
import { money } from "@/lib/nudge/money";
import { chart, dayText } from "@/lib/nudge/plan-view";

/** One line for the expected balance, shaded for the likely range. Drag, hover or use arrow keys to read a day. */
export function ForecastChart({ forecast, today }: { forecast: Forecast; today: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const c = chart(forecast, today);
  const last = forecast.line.length - 1;
  const day = picked === null ? null : Math.min(picked, last);
  const clamp = (value: number) => Math.min(last, Math.max(0, value));

  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setPicked(clamp(Math.round(((event.clientX - box.left) / box.width) * last)));
  };
  const key = (event: React.KeyboardEvent) => {
    const from = day ?? 0;
    const to = ({ ArrowRight: from + 1, ArrowUp: from + 1, ArrowLeft: from - 1, ArrowDown: from - 1, PageUp: from + 7, PageDown: from - 7, Home: 0, End: last } as Record<string, number>)[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setPicked(clamp(to));
  };

  return (
    <figure>
      <p aria-hidden className="min-h-10 text-sm">
        {day === null ? "Touch or point at the chart to see any day." : dayText(forecast, today, day)}
      </p>
      <div className="mt-2 flex">
        <div aria-hidden className="relative w-12 shrink-0 text-xs text-slate">
          {c.ticks.map((tick) => (
            <span key={tick} className="absolute right-2 -translate-y-1/2 tabular-nums" style={{ top: `${c.y(tick)}%` }}>
              {money(tick)}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Forecast by day"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={day ?? 0}
          aria-valuetext={dayText(forecast, today, day ?? 0)}
          className="relative h-44 flex-1 cursor-crosshair touch-pan-y"
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
          onKeyDown={key}
        >
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible text-moss">
            {c.ticks.map((tick) => (
              <line key={tick} x1="0" x2="100" y1={c.y(tick)} y2={c.y(tick)} className={tick === 0 ? "stroke-slate" : "stroke-line"} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <polygon points={c.band} fill="currentColor" fillOpacity="0.18" />
            <polyline points={c.line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {day !== null && (
            <>
              <span aria-hidden className="absolute inset-y-0 w-px bg-slate" style={{ left: `${c.x(day)}%` }} />
              <span
                aria-hidden
                className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-moss"
                style={{ left: `${c.x(day)}%`, top: `${c.y(forecast.line[day])}%` }}
              />
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="relative ml-12 mt-2 h-4 text-xs text-slate">
        <span className="absolute left-0">Today</span>
        {c.months.map((month) => (
          <span key={month.x} className="absolute -translate-x-1/2" style={{ left: `${month.x}%` }}>
            {month.label}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 bg-moss" /> Expected
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-4 bg-moss/20" /> Likely range (8 in 10 simulated futures)
        </span>
      </figcaption>
    </figure>
  );
}
