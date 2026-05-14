"use client";

import RoleGuard from "@/components/RoleGuard";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/constants/roles";

function RoleCard({ title, description, items }) {
  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
      <h3 className="text-xl font-semibold text-secondbrown">{title}</h3>
      <p className="mt-2 text-sm text-gray-500">{description}</p>
      <ul className="mt-4 space-y-2 text-sm text-gray-700">
        {items.map((item) => (
          <li key={item}>• {item}</li>
        ))}
      </ul>
    </div>
  );
}

export default function PermissionsPage() {
  const { user, role, roleSource, membership } = useAuth();

  return (
    <RoleGuard allowedRoles={[ROLES.ADMIN]}>
      <div className="space-y-6">
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
          <h1 className="text-2xl font-semibold text-secondbrown">Hierarchical Permissions</h1>
          <p className="mt-2 text-sm text-gray-500">
            This page shows the current frontend role integration status and how permissions are mapped.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">Current user</p>
              <p className="mt-2 text-sm text-gray-700">{user?.email || "-"}</p>
            </div>

            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">Resolved role</p>
              <p className="mt-2 text-sm font-medium text-secondbrown">{role || "-"}</p>
            </div>

            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">Role source</p>
              <p className="mt-2 text-sm text-gray-700">{roleSource || "-"}</p>
            </div>

            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">Membership payload</p>
              <pre className="mt-2 text-xs text-gray-600 whitespace-pre-wrap break-words">
                {JSON.stringify(membership, null, 2) || "null"}
              </pre>
            </div>
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-3">
          <RoleCard
            title="Admin"
            description="Full system control."
            items={[
              "Access dashboard",
              "Access video capturing flow",
              "Access catalog management",
              "Access permissions page",
              "Access settings",
            ]}
          />
          <RoleCard
            title="Manager"
            description="Operational management without system-level permission control."
            items={[
              "Access dashboard",
              "Access video capturing flow",
              "Access catalog management",
              "Access settings",
              "Cannot access permissions page",
            ]}
          />
          <RoleCard
            title="Staff"
            description="Basic day-to-day workflow access."
            items={[
              "Access dashboard",
              "Access video capturing flow",
              "Access recognition and edit results",
              "Access personal settings",
              "Cannot access catalog management",
            ]}
          />
        </section>
      </div>
    </RoleGuard>
  );
}