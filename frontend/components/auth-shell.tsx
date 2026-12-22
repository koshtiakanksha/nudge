"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Loaded separately so the public home page never downloads or starts Supabase.
const AuthGate = dynamic(() => import("@/components/auth-gate").then((m) => m.AuthGate));

export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <>{children}</>;
  return <AuthGate>{children}</AuthGate>;
}
