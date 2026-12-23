import type { Metadata } from "next";
import { NudgeApp } from "@/components/nudge/app";

export const metadata: Metadata = {
  title: "Nudge",
  description: "What's left to spend this week. No sign-up.",
  robots: { index: false }, // temporary address
};

export default function NextPage() {
  return <NudgeApp />;
}
