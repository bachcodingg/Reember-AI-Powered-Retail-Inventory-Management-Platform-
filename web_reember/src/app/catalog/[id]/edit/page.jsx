"use client";

import React, { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTopBarMenu } from "@/context/TopBarMenuContext";
import icons from "@/constants/icons";

function Card({ children, className = "" }) {
  return (
    <section className={["w-full rounded-2xl bg-white p-6", className].join(" ")}>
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

function InputField({ label, name, value, onChange, type = "text", disabled }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm text-gray-500">{label}</label>
      <input
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
          disabled ? "bg-gray-100 text-gray-500" : "focus:ring-2 focus:ring-primary/40"
        }`}
      />
    </div>
  );
}

function TextAreaField({ label, name, value, onChange }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm text-gray-500">{label}</label>
      <textarea
        name={name}
        value={value}
        onChange={onChange}
        rows={3}
        className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
      />
    </div>
  );
}

export default function EditProductPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { setMenuItems } = useTopBarMenu();

  const [status, setStatus] = useState("loading");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const [form, setForm] = useState({
    id: "",
    name: "",
    store_id: "",
    sku: "",
    barcode: "",
    brand: "",
    category: "",
    pack_size: "",
    current_stock: "",
    low_stock_threshold: "",
    notes: "",
  });

  useEffect(() => {
    let alive = true;

    const fetchItem = async () => {
      try {
        const res = await fetch(`/api/products/${id}/`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed to fetch product");

        const data = await res.json();
        if (!alive) return;

        const product = data.rows?.[0] || data;

        setForm({
          id: product.id ?? "",
          name: product.name || "",
          store_id: product.store_id || "",
          sku: product.sku || "",
          barcode: product.barcode || "",
          brand: product.brand || "",
          category: product.category || "",
          pack_size: product.pack_size || "",
          current_stock: product.current_stock ?? "",
          low_stock_threshold: product.low_stock_threshold ?? "",
          notes: product.notes || "",
        });

        setStatus("ready");
      } catch {
        if (alive) setStatus("error");
      }
    };

    fetchItem();
    return () => {
      alive = false;
    };
  }, [id]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    try {
      setSaving(true);

      const res = await fetch(`/api/products/${id}/`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          current_stock: Number(form.current_stock),
          low_stock_threshold: Number(form.low_stock_threshold),
        }),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || "Failed to update product");
      }

      setToast("Saved successfully!");
      // Navigate back to catalog with cache bypass to force immediate fresh data
      router.push(`/catalog?refresh=${Date.now()}&_bypass_cache=true`);
    } catch (err) {
      setToast(err.message || "Failed to update product");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this product?")) return;

    try {
      const res = await fetch(`/api/products/${id}/`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || "Delete failed");
      }

      router.push("/catalog");
    } catch (err) {
      setToast(err.message || "Delete failed");
    }
  };

  useEffect(() => {
    setMenuItems([
      { label: "Save", icon: icons.checkIcon, onPress: handleSave },
      { label: "Cancel", icon: icons.closeIcon, onPress: () => router.back() },
      { label: "Delete", icon: icons.deleteIcon, danger: true, onPress: handleDelete },
    ]);
    return () => setMenuItems([]);
  }, [form, router, setMenuItems]);

  if (status === "loading") {
    return <div className="text-center text-gray-500 mt-6">Loading...</div>;
  }

  if (status === "error") {
    return <div className="text-center text-gray-500 mt-6">Failed to load.</div>;
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl mx-auto">
      <Toast message={toast} onClose={() => setToast("")} />

      <Card>
        <div className="mb-6">
          <div className="text-base font-semibold text-primary mb-3">
            Basic Info
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InputField label="Product ID" value={form.id} disabled />
            <InputField label="Store ID" value={form.store_id} disabled />
            <InputField label="SKU" value={form.sku} disabled />
            <InputField label="Barcode" value={form.barcode} disabled />

            <InputField label="Name" name="name" value={form.name} onChange={handleChange} />
            <InputField label="Category" name="category" value={form.category} onChange={handleChange} />

            <InputField label="Brand" value={form.brand} disabled />
            <InputField label="Pack Size" name="pack_size" value={form.pack_size} onChange={handleChange} />
          </div>
        </div>

        <div className="mb-6">
          <div className="text-base font-semibold text-primary mb-3">
            Inventory
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InputField
              label="Current Stock"
              name="current_stock"
              type="number"
              value={form.current_stock}
              onChange={handleChange}
            />
            <InputField
              label="Low Stock Threshold"
              name="low_stock_threshold"
              type="number"
              value={form.low_stock_threshold}
              onChange={handleChange}
            />
          </div>
        </div>

        <div>
          <div className="text-base font-semibold text-primary mb-3">
            Notes
          </div>
          <TextAreaField label="Notes" name="notes" value={form.notes} onChange={handleChange} />
        </div>

        <div className="mt-8 flex gap-3">
          <button
            onClick={() => router.back()}
            className="flex-1 rounded-xl bg-gray-100 py-3 text-sm font-medium text-gray-700"
          >
            Cancel
          </button>

          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 rounded-xl bg-primary py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </Card>
    </div>
  );
}