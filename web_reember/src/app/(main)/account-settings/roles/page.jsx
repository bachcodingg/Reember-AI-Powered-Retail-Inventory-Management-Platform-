"use client";

import { useEffect, useMemo, useState } from "react";
import RoleGuard from "@/components/RoleGuard";
import { ROLES } from "@/constants/roles";

const ROLE_OPTIONS = [
  { value: "admin", label: "Admin" },
  { value: "manager", label: "Manager" },
  { value: "staff", label: "Staff" },
];

function Card({ children, className = "" }) {
  return (
    <section className={["w-full rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5", className].join(" ")}>
      {children}
    </section>
  );
}

function Toast({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
      <div className="flex items-center gap-3">
        <span>{message}</span>
        <button onClick={onClose} className="text-white/80 hover:text-white">✕</button>
      </div>
    </div>
  );
}

export default function RoleAssignmentPage() {
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");

  async function loadMemberships() {
    setLoading(true);
    try {
      const res = await fetch("/api/memberships", {
        method: "GET",
        cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data?.error || "Failed to load memberships");
      }

      setMemberships(data?.results || []);
    } catch (err) {
      setToast(err.message || "Failed to load memberships");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMemberships();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredMemberships = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return memberships;

    return memberships.filter((m) => {
      return (
        String(m.email || "").toLowerCase().includes(q) ||
        String(m.role || "").toLowerCase().includes(q) ||
        String(m.external_user_id || "").toLowerCase().includes(q)
      );
    });
  }, [memberships, search]);

  const updateLocalMembership = (membershipId, patch) => {
    setMemberships((prev) =>
      prev.map((m) => (m.id === membershipId ? { ...m, ...patch } : m))
    );
  };

  const handleRoleChange = (membershipId, nextRole) => {
    updateLocalMembership(membershipId, { role: nextRole });
  };

  const handleActiveChange = (membershipId, checked) => {
    updateLocalMembership(membershipId, { is_active: checked });
  };

  const handleSave = async (membership) => {
    setSavingId(membership.id);
    try {
      const res = await fetch(`/api/memberships/${membership.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: membership.role,
          is_active: membership.is_active,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data?.error || "Failed to update membership");
      }

      const updated = data?.membership;
      if (updated) {
        updateLocalMembership(membership.id, updated);
      }

      setToast("Role assignment updated");
    } catch (err) {
      setToast(err.message || "Failed to update membership");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <RoleGuard allowedRoles={[ROLES.ADMIN]}>
      <div className="space-y-6 max-w-5xl">
        <Toast message={toast} onClose={() => setToast("")} />

        <Card>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-secondbrown">Role Assignment</h1>
              <p className="mt-2 text-sm text-gray-500">
                Manage roles for members in your current store. Changes are applied to real store memberships.
              </p>
            </div>

            <div className="w-full md:w-80">
              <label className="mb-2 block text-sm font-medium text-gray-600">Search members</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by email or role"
                className="w-full rounded-xl border border-gray-300 px-4 py-2 outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
        </Card>

        <Card>
          {loading ? (
            <div className="py-10 text-center text-gray-500">Loading memberships...</div>
          ) : filteredMemberships.length === 0 ? (
            <div className="py-10 text-center text-gray-500">No memberships found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-sm text-gray-500">
                    <th className="px-3 py-3 font-medium">Email</th>
                    <th className="px-3 py-3 font-medium">External User ID</th>
                    <th className="px-3 py-3 font-medium">Store</th>
                    <th className="px-3 py-3 font-medium">Role</th>
                    <th className="px-3 py-3 font-medium">Active</th>
                    <th className="px-3 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMemberships.map((membership) => (
                    <tr key={membership.id} className="border-b border-gray-50 align-middle">
                      <td className="px-3 py-4 text-sm text-gray-700">{membership.email}</td>
                      <td className="px-3 py-4 text-xs text-gray-500 break-all">{membership.external_user_id}</td>
                      <td className="px-3 py-4 text-sm text-gray-700">{membership.store_id}</td>
                      <td className="px-3 py-4">
                        <select
                          value={membership.role}
                          onChange={(e) => handleRoleChange(membership.id, e.target.value)}
                          className="rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                        >
                          {ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-4">
                        <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={Boolean(membership.is_active)}
                            onChange={(e) => handleActiveChange(membership.id, e.target.checked)}
                          />
                          <span>{membership.is_active ? "Active" : "Inactive"}</span>
                        </label>
                      </td>
                      <td className="px-3 py-4">
                        <button
                          type="button"
                          disabled={savingId === membership.id}
                          onClick={() => handleSave(membership)}
                          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                        >
                          {savingId === membership.id ? "Saving..." : "Save"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </RoleGuard>
  );
}