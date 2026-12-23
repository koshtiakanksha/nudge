import type { Metadata } from "next";
import { StudentRunway } from "@/components/student-runway";

export const metadata: Metadata = {
  title: "Will my money last the semester? — Nudge",
  description: "See how long your money lasts and what's safe to spend each week. No sign-up.",
};

export default function QuickAnswerPage() {
  return <StudentRunway />;
}
