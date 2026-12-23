"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Loaded separately so the public pages never download or start Supabase.
const AuthGate = dynamic(() => import("@/components/auth-gate").then((m) => m.AuthGate));

export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // "/next" is the rebuilt app's temporary address until it moves to "/".
  if (pathname === "/" || pathname === "/next") return <>{children}</>;
  return <AuthGate>{children}</AuthGate>;
}
