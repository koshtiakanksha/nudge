import Link from "next/link";

export const metadata = {
  title: "Privacy — Nudge",
  description: "What Nudge collects, where it's stored, who can see it, and how to delete it.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-2 text-sm text-slate space-y-2 leading-relaxed">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-paper px-6 py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm text-moss hover:underline">
          ← Back to Nudge
        </Link>

        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">Privacy</h1>
        <p className="mt-2 text-sm text-slate">
          Plain-English summary of how Nudge handles your data. Nudge is built to
          store and share as little as possible.
        </p>

        <Section title="What we collect">
          <p>
            The money details you enter or upload: your balance, planned income and
            expenses, and transactions from any statement you choose to upload. Your
            email address, used for sign-in. That&apos;s it — Nudge does not link to
            your bank and never asks for bank login details.
          </p>
        </Section>

        <Section title="Where it's stored">
          <p>
            Your data lives in a Postgres database hosted by Supabase, which also
            handles sign-in. Uploaded statement files are parsed in memory and then
            discarded — the file itself is never saved. We keep only the
            transactions we read from it, and long account/card numbers in
            descriptions are masked (for example, <code>•••6789</code>) before being
            stored.
          </p>
        </Section>

        <Section title="Who can see it">
          <p>
            Only you. Every record is tied to your account, and the app enforces that
            one account can never read another&apos;s data.
          </p>
          <p>
            To categorize transactions and answer questions, Nudge sends some
            details to an AI provider (Anthropic&apos;s Claude): merchant names,
            amounts, and categories. Before anything is sent, account and card
            numbers are redacted. The AI never produces the numbers Nudge shows you —
            those always come from Nudge&apos;s own calculations.
          </p>
        </Section>

        <Section title="How to delete it">
          <p>
            Go to <Link href="/settings" className="text-moss hover:underline">Settings</Link>.
            &ldquo;Export my data&rdquo; downloads everything we store as a file.
            &ldquo;Delete my account&rdquo; permanently removes your account and all
            of your data. Deletion is immediate and cannot be undone.
          </p>
        </Section>

        <Section title="Not financial advice">
          <p>
            Nudge is an educational planning tool, not financial advice. Its
            forecasts are estimates and can be wrong; use them as a guide, not a
            guarantee.
          </p>
        </Section>
      </div>
    </main>
  );
}
