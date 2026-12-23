"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const MS = 700;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A number that counts from what it was to what it is. Screen readers and still-motion settings get the final one. */
export function CountUp({ value, show }: { value: number; show: (value: number) => string }) {
  const node = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const format = useRef(show);
  format.current = show;
  const final = show(value);

  useBeforePaint(() => {
    const element = node.current;
    const start = from.current;
    from.current = value;
    if (!element || start === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let began: number | null = null;
    const write = (text: string) => void (element.textContent = text);
    const step = (now: number) => {
      began ??= now;
      const done = Math.min(1, (now - began) / MS);
      write(done === 1 ? final : format.current(Math.round(start + (value - start) * (1 - (1 - done) ** 3))));
      if (done < 1) frame = requestAnimationFrame(step);
    };
    write(format.current(Math.round(start)));
    frame = requestAnimationFrame(step);
    // Frames stop in a hidden tab, so make sure it ends up right.
    const finish = window.setTimeout(() => write(final), MS + 300);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(finish);
      write(final);
    };
  }, [value, final]);

  return <span ref={node}>{final}</span>;
}
