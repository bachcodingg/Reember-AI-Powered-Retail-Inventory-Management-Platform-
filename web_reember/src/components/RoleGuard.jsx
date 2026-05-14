"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

export default function RoleGuard({ allowedRoles = [], children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, authenticated, role } = useAuth();

  useEffect(() => {
    if (loading) return;

    if (!authenticated) {
      router.replace("/sign-in");
      return;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
      router.replace(`/unauthorized?from=${encodeURIComponent(pathname)}`);
    }
  }, [loading, authenticated, role, allowedRoles, pathname, router]);

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center text-secondbrown">
        Loading permissions...
      </div>
    );
  }

  if (!authenticated) return null;
  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) return null;

  return children;
}