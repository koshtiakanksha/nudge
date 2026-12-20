"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";
import { Sidebar } from "@/components/sidebar";

export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseClient();

    const publicPaths = ["/login", "/privacy"];

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);

      if (!data.session && !publicPaths.includes(pathname)) {
        router.replace("/login");
      } else if (data.session && pathname === "/login") {
        router.replace("/");
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setChecking(false);

      if (!nextSession && !publicPaths.includes(pathname)) {
        router.replace("/login");
      }
    });

    return () => subscription.unsubscribe();
  }, [pathname, router]);

  // Public pages that don't require a session.
  if (pathname === "/login" || pathname === "/privacy") {
    return <>{children}</>;
  }

  if (checking || !session) {
    return (
      <main className="min-h-screen bg-paper flex items-center justify-center">
        <p className="text-sm text-slate">Checking your session…</p>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 min-w-0">{children}</main>
        <footer className="px-8 py-4 border-t border-line text-xs text-slate">
          Nudge is an educational planning tool, not financial advice.{" "}
          <a href="/privacy" className="text-moss hover:underline">
            Privacy
          </a>
        </footer>
      </div>
    </div>
  );
}