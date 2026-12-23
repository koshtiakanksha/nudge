import type { Metadata, Viewport } from "next";
import { NudgeApp } from "@/components/nudge/app";

export const metadata: Metadata = {
  title: "Nudge — what's left to spend this week",
  description: "Know what you can spend this week and whether your money lasts the semester. No sign-up, no bank login.",
};

// Lets the bottom tabs sit clear of the iPhone's home bar.
export const viewport: Viewport = { viewportFit: "cover" };

export default function HomePage() {
  return <NudgeApp />;
}
