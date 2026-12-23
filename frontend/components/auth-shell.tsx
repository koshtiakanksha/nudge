"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Loaded separately so the public pages never download or start Supabase.
const AuthGate = dynamic(() => import("@/components/auth-gate").then((m) => m.AuthGate));

export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/quick") return <>{children}</>;
  return <AuthGate>{children}</AuthGate>;
}
