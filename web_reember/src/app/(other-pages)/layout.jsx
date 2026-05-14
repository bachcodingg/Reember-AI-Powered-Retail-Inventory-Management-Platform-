"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

const PUBLIC_PATHS = ["/verify-account"];

export default function OthersLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, authenticated, canAccess } = useAuth();

  const isPublicPath = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

  useEffect(() => {
    if (loading || isPublicPath) return;

    if (!authenticated) {
      router.replace("/sign-in");
      return;
    }

    if (!canAccess(pathname)) {
      router.replace(`/unauthorized?from=${encodeURIComponent(pathname)}`);
    }
  }, [loading, authenticated, pathname, canAccess, router, isPublicPath]);

  if (loading && !isPublicPath) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-secondbrown">
        Loading session...
      </div>
    );
  }

  if (isPublicPath) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <div className="flex flex-col flex-1 min-w-0">
          <main className="flex-1 px-4 pt-4 pb-24 md:pb-8">
            {children}
          </main>
        </div>
      </div>
    );
  }

  if (!authenticated || !canAccess(pathname)) return null;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <div className="flex flex-col flex-1 min-w-0">
        <main className="flex-1 px-4 pt-4 pb-24 md:pb-8">
          {children}
        </main>
      </div>
    </div>
  );
}