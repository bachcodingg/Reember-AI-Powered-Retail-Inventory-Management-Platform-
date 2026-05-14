"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";
import { TopBarMenuProvider } from "@/context/TopBarMenuContext";
import { useAuth } from "@/context/AuthContext";

export default function MainLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, authenticated, canAccess } = useAuth();

  useEffect(() => {
    if (loading) return;

    if (!authenticated) {
      router.replace("/sign-in");
      return;
    }

    if (!canAccess(pathname)) {
      router.replace(`/unauthorized?from=${encodeURIComponent(pathname)}`);
    }
  }, [loading, authenticated, pathname, canAccess, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-secondbrown">
        Loading session...
      </div>
    );
  }

  if (!authenticated || !canAccess(pathname)) return null;

  return (
    <TopBarMenuProvider>
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex flex-col flex-1 md:ml-64 min-w-0">
          <TopBar />
          <main className="flex-1 px-4 md:px-8 pt-4 pb-24 md:pb-8 overflow-x-hidden">
            {children}
          </main>
        </div>
      </div>
    </TopBarMenuProvider>
  );
}