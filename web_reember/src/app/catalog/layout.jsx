"use client";

import Sidebar from "@/components/Sidebar";
import TopBarSecondary from "@/components/TopBarSecondary";
import { TopBarMenuProvider } from "@/context/TopBarMenuContext";

export default function ProductLayout({ children }) {
  return (
    <TopBarMenuProvider>
      <div className="flex min-h-screen bg-gray-50">
        <div className="hidden md:block">
          <Sidebar />
        </div>

        <div className="flex flex-col flex-1 md:ml-64 min-w-0">
          <TopBarSecondary />
          <main className="flex-1 px-4 md:px-8 pt-4 pb-24 md:pb-8">
            {children}
          </main>
        </div>
      </div>
    </TopBarMenuProvider>
  );
}