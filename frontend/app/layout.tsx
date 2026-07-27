import type { Metadata } from "next";
import "./globals.css";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = {
  title: "Nudge — your personal finance copilot",
  description:
    "AI-powered budgeting, forecasting, and money nudges that keep you on track.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-body bg-paper text-ink min-h-screen">
        <AuthShell>{children}</AuthShell>
      </body>
    </html>
  );
}