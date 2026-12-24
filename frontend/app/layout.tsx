import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthShell } from "@/components/auth-shell";
import { OfflineSupport } from "@/components/offline-support";
import { PageViews } from "@/components/page-views";

export const metadata: Metadata = {
  title: "Nudge — your personal finance copilot",
  description:
    "AI-powered budgeting, forecasting, and money nudges that keep you on track.",
  applicationName: "Nudge",
  appleWebApp: { capable: true, title: "Nudge", statusBarStyle: "default" },
  other: { "mobile-web-app-capable": "yes" }, // the current name for the Apple one above
};

export const viewport: Viewport = { themeColor: "#F6F3EC" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-body bg-paper text-ink min-h-screen">
        <AuthShell>{children}</AuthShell>
        <OfflineSupport />
        <PageViews />
      </body>
    </html>
  );
}