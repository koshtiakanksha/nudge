"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [signingUp, setSigningUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setMessage(null);
    setError(null);

    const supabase = getSupabaseClient();

    try {
      if (signingUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/login`,
          },
        });

        if (signUpError) throw signUpError;

        if (data.session) {
          router.push("/dashboard");
        } else {
          setMessage("Check your email to confirm your account.");
        }
      } else {
        const { error: signInError } =
          await supabase.auth.signInWithPassword({
            email,
            password,
          });

        if (signInError) throw signInError;
        router.push("/dashboard");
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Authentication failed."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-paper flex items-center justify-center px-6">
      <div className="w-full max-w-md border border-line rounded-xl bg-white p-8 shadow-sm">
        <p className="text-sm uppercase tracking-widest text-moss">Nudge</p>
        <h1 className="mt-2 text-3xl font-display font-semibold text-ink">
          {signingUp ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-slate">
          {signingUp
            ? "Start building a clearer picture of your spending."
            : "Sign in to view your financial dashboard."}
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <label className="block">
            <span className="text-sm text-ink">Email</span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-md border border-line px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm text-ink">Password</span>
            <input
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-md border border-line px-3 py-2"
            />
          </label>

          {message && <p className="text-sm text-moss">{message}</p>}
          {error && <p className="text-sm text-clay">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-moss px-4 py-2.5 text-paper disabled:opacity-60"
          >
            {loading
              ? "Please wait…"
              : signingUp
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setSigningUp((current) => !current);
            setMessage(null);
            setError(null);
          }}
          className="mt-5 w-full text-sm text-moss hover:underline"
        >
          {signingUp
            ? "Already have an account? Sign in"
            : "New to Nudge? Create an account"}
        </button>

        <p className="mt-6 text-xs text-slate text-center">
          Nudge is an educational planning tool, not financial advice.{" "}
          <a href="/privacy" className="text-moss hover:underline">
            Privacy
          </a>
        </p>
      </div>
    </main>
  );
}