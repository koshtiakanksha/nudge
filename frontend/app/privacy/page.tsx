import Link from "next/link";

export const metadata = {
  title: "Privacy — Nudge",
  description: "Your numbers stay in your browser. What the signed-in version stores, and how to delete it.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
      <div className="mt-2 text-sm text-slate space-y-2 leading-relaxed">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <main className="nudge min-h-screen bg-paper px-6 py-12 text-ink">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm text-moss hover:underline">
          ← Back to Nudge
        </Link>

        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">Privacy</h1>
        <p className="mt-2 text-base text-ink">
          Nudge keeps your numbers in your browser. They&apos;re never sent to us or anyone else, and there&apos;s no account to make.
        </p>
        <p className="mt-2 text-sm text-slate">
          That covers the main app and the quick page. An earlier version with accounts works differently, and is described further down.
        </p>

        <Section title="What's saved, and where">
          <p>
            Everything you type, such as your balance, income, categories and purchases, is saved in this browser on this device. We can&apos;t see it, and it doesn&apos;t sync to your other devices.
          </p>
          <p>
            Anyone who can use this browser can open it. Clearing your browser&apos;s site data deletes it, so export a backup from Settings now and then. The backup file goes where you save it, and isn&apos;t encrypted.
          </p>
        </Section>

        <Section title="What isn't collected">
          <p>
            No bank login, no ads and no AI. Store names and typos are worked out on your device.
          </p>
          <p>
            Like any website, Nudge&apos;s host (Vercel) gets basic details when your browser loads the page, such as your IP address. Your numbers aren&apos;t part of that.
          </p>
        </Section>

        <Section title="Counting visits">
          <p>
            Nudge counts visits with Vercel Web Analytics, on every page. It records which page was opened and when, the site you came from, your rough location (such as your city), and your device and browser type. It doesn&apos;t use cookies or tie visits to you.
          </p>
          <p>It never gets your numbers, or anything else you type.</p>
        </Section>

        <Section title="How to delete it">
          <p>
            In the main app, open Settings and choose &ldquo;Start over&rdquo;. On the quick page, choose &ldquo;Clear&rdquo;. Backup files you exported are yours to delete.
          </p>
        </Section>

        <hr className="mt-10 border-line" />
        <h2 className="mt-8 font-display text-2xl font-semibold text-ink">If you sign in to the earlier version</h2>
        <p className="mt-2 text-sm text-slate">This part only applies if you make an account. It doesn&apos;t get anything from the app above.</p>

        <Section title="What it stores">
          <p>
            Your email address, the money details you enter, transactions from statements you upload, and your chat messages. They&apos;re kept in a database hosted by Supabase, which also handles sign-in.
          </p>
          <p>
            Uploaded statement files are read and then discarded. Only the transactions are kept, and long account or card numbers in descriptions are masked (for example, <code>•••6789</code>).
          </p>
          <p>
            Linking a bank is optional and goes through Plaid, so Nudge never sees your bank password. If you link one, it stores the bank&apos;s name, account names and balances, transactions, and an encrypted access key.
          </p>
        </Section>

        <Section title="Who can see it">
          <p>Your records are tied to your account, and other accounts can&apos;t read them.</p>
          <p>
            To categorize transactions and answer questions, some details go to an AI provider (Anthropic&apos;s Claude): merchant names, amounts, categories and what you type in chat. Account and card numbers are masked first.
          </p>
        </Section>

        <Section title="How to delete your account">
          <p>
            Sign in and go to{" "}
            <Link href="/settings" className="text-moss hover:underline">
              Settings
            </Link>
            . &ldquo;Export my data&rdquo; downloads what&apos;s stored. &ldquo;Delete my account&rdquo; removes your account and its data from Nudge, and can&apos;t be undone.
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
