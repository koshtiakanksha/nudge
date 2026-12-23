import type { Metadata, Viewport } from "next";
import { NudgeApp } from "@/components/nudge/app";

export const metadata: Metadata = {
  title: "Nudge — what you keep each month",
  description: "See what you keep, spend and invest each month. No sign-up, no bank login.",
};

// Lets the bottom bar sit clear of the iPhone's home bar, and matches the page in light and dark.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBFAF8" },
    { media: "(prefers-color-scheme: dark)", color: "#101412" },
  ],
};

export default function HomePage() {
  return <NudgeApp />;
}
