"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Loaded separately so the public pages never download or start Supabase.
const AuthGate = dynamic(() => import("@/components/auth-gate").then((m) => m.AuthGate));

const PUBLIC_PAGES = ["/", "/quick", "/privacy"];

export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (PUBLIC_PAGES.includes(pathname)) return <>{children}</>;
  return <AuthGate>{children}</AuthGate>;
}
