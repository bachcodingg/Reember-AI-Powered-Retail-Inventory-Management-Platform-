"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export default function UnauthorizedPage() {
  const searchParams = useSearchParams();
  const from = searchParams.get("from");

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-lg rounded-3xl bg-white p-8 shadow-sm ring-1 ring-black/5 text-center">
        <h1 className="text-3xl font-semibold text-secondbrown">Access Denied</h1>
        <p className="mt-4 text-gray-600">
          You do not have permission to access this page.
        </p>
        {from && (
          <p className="mt-2 text-sm text-gray-400">
            Requested route: {from}
          </p>
        )}
        <div className="mt-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}