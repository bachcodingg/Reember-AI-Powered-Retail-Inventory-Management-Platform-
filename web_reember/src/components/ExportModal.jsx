"use client";

import React, { useEffect, useState, useCallback } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const ALL_COLUMNS = [
  { field: "name",                label: "Name" },
  { field: "sku",                 label: "SKU" },
  { field: "barcode",             label: "Barcode" },
  { field: "brand",               label: "Brand" },
  { field: "category",            label: "Category" },
  { field: "pack_size",           label: "Pack Size" },
  { field: "current_stock",       label: "Current Stock" },
  { field: "low_stock_threshold", label: "Low Stock Threshold" },
  { field: "notes",               label: "Notes" },
];

function SectionLabel({ children }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
      {children}
    </p>
  );
}

function Pill({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "rounded-xl px-3 py-2 text-sm font-medium ring-1 transition-colors",
        active
          ? "bg-primary text-white ring-primary"
          : "bg-white text-gray-600 ring-black/10 hover:bg-gray-50",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function CheckChip({ label, checked, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 transition-colors text-left",
        checked
          ? "bg-primary/10 text-primary ring-primary/30 font-medium"
          : "bg-white text-gray-600 ring-black/10 hover:bg-gray-50",
      ].join(" ")}
    >
      <span className={[
        "flex h-4 w-4 flex-shrink-0 items-center justify-center rounded",
        checked ? "bg-primary" : "bg-gray-200",
      ].join(" ")}>
        {checked && (
          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
            <path d="M1 4l3 3 5-6" stroke="white" strokeWidth="1.5"
              strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      {label}
    </button>
  );
}

export default function ExportModal({ open, onClose, storeId, currentSearch = "" }) {
  const [filterOptions, setFilterOptions] = useState({ categories: [], brands: [] });
  const [config, setConfig] = useState({
    format:       "csv",
    columns:      ALL_COLUMNS.map((c) => c.field),
    category:     "",
    brand:        "",
    stock_status: "all",
    search:       currentSearch,
  });

  const [status,   setStatus]   = useState("idle"); // idle | creating | ready | error
  const [errorMsg, setErrorMsg] = useState("");

  // Sync search from parent when modal opens
  useEffect(() => {
    if (open) setConfig((c) => ({ ...c, search: currentSearch }));
  }, [open, currentSearch]);

  // Load categories + brands for filter dropdowns
  useEffect(() => {
    if (!open || filterOptions.categories.length > 0) return;
    fetch(`${API_BASE}/api/products/list/?page=1&page_size=1000`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        const rows = data.results ?? [];
        const cats   = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort();
        const brands = [...new Set(rows.map((r) => r.brand).filter(Boolean))].sort();
        setFilterOptions({ categories: cats, brands });
      })
      .catch(() => {}); // non-fatal
  }, [open]);

  const patch = useCallback((key, val) => {
    setConfig((c) => ({ ...c, [key]: val }));
  }, []);

  const toggleColumn = (field) => {
    patch(
      "columns",
      config.columns.includes(field)
        ? config.columns.filter((c) => c !== field)
        : [...config.columns, field],
    );
  };

  const getToken = () => {
    // Adjust this to wherever your app stores the auth token
    return localStorage.getItem("access_token") || sessionStorage.getItem("access_token") || "";
  };

  const startExport = async () => {
    if (config.columns.length === 0) { setErrorMsg("Select at least one column."); return; }
    setErrorMsg("");
    setStatus("creating");

    const filters = {};
    if (config.search)                 filters.search       = config.search;
    if (config.category)               filters.category     = config.category;
    if (config.brand)                  filters.brand        = config.brand;
    if (config.stock_status !== "all") filters.stock_status = config.stock_status;

    const allSelected = config.columns.length === ALL_COLUMNS.length;
    const exportType  = allSelected ? "catalog" : "custom";
    const token       = getToken();

    try {
      const res = await fetch(`${API_BASE}/api/exports/?store_id=${storeId}`, {
        method:      "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name:        `catalog_export_${new Date().toISOString().slice(0, 10)}`,
          export_type: exportType,
          columns:     config.columns,
          filters,
          file_format: config.format,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || `Server error ${res.status}`);
      }

      const data = await res.json();
      // process_export runs synchronously — file is ready immediately after POST
      // Trigger download directly using the returned export id
      triggerDownload(data.id);
      setStatus("ready");
    } catch (e) {
      setErrorMsg(e.message ?? "Failed to start export");
      setStatus("error");
    }
  };

  const triggerDownload = (id) => {
    const token = getToken();
    // If auth uses cookies: no token needed in URL, credentials:include handles it.
    // If auth uses Bearer: open via fetch-blob or append token as query param (less ideal).
    // Simplest approach that works for both: anchor with credentials via fetch.
    if (token) {
      fetch(`${API_BASE}/api/exports/${id}/download/?store_id=${storeId}`, {
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.blob())
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          const a   = document.createElement("a");
          a.href     = url;
          a.download = `products_export.${config.format}`;
          a.click();
          URL.revokeObjectURL(url);
        })
        .catch(() => setErrorMsg("Download failed."));
    } else {
      // Cookie-based auth — direct anchor works
      const a    = document.createElement("a");
      a.href     = `${API_BASE}/api/exports/${id}/download/?store_id=${storeId}`;
      a.download = `products_export.${config.format}`;
      a.click();
    }
  };

  const reset = () => {
    setStatus("idle");
    setErrorMsg("");
  };

  const handleClose = () => { reset(); onClose(); };

  if (!open) return null;


  return (
    <>
      {/* Scrim */}
      <button className="fixed inset-0 z-40 bg-black/20" onClick={handleClose} aria-label="Close" />

      {/* Panel */}
      <div className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2
                      rounded-2xl bg-gray-50 shadow-2xl ring-1 ring-black/10 flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 flex-shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Export catalog</h2>
            <p className="text-xs text-gray-500 mt-0.5">Choose format, columns and filters</p>
          </div>
          <button
            onClick={handleClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white ring-1 ring-black/10 text-gray-500 hover:text-gray-800"
          >✕</button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 py-4 flex flex-col gap-5">

          {/* Format */}
          <div>
            <SectionLabel>Format</SectionLabel>
            <div className="flex gap-2">
              {["csv", "xlsx"].map((f) => (
                <Pill key={f} active={config.format === f} onClick={() => patch("format", f)}>
                  {f === "csv" ? "CSV" : "Excel (.xlsx)"}
                </Pill>
              ))}
            </div>
          </div>

          {/* Columns */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel>Columns</SectionLabel>
              <button
                type="button"
                onClick={() =>
                  patch("columns",
                    config.columns.length === ALL_COLUMNS.length
                      ? []
                      : ALL_COLUMNS.map((c) => c.field)
                  )
                }
                className="text-xs text-primary font-semibold hover:underline"
              >
                {config.columns.length === ALL_COLUMNS.length ? "Deselect all" : "Select all"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_COLUMNS.map((col) => (
                <CheckChip
                  key={col.field}
                  label={col.label}
                  checked={config.columns.includes(col.field)}
                  onClick={() => toggleColumn(col.field)}
                />
              ))}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-3">
            <SectionLabel>Filters</SectionLabel>

            {config.search && (
              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-black/10">
                <span className="text-gray-500 flex-shrink-0">Search:</span>
                <span className="font-medium text-gray-800 truncate mx-2 flex-1 text-right">
                  &ldquo;{config.search}&rdquo;
                </span>
                <button onClick={() => patch("search", "")} className="text-gray-400 hover:text-gray-700 flex-shrink-0">✕</button>
              </div>
            )}

            {filterOptions.categories.length > 0 && (
              <div>
                <p className="text-xs text-gray-500 mb-1">Category</p>
                <select
                  value={config.category}
                  onChange={(e) => patch("category", e.target.value)}
                  className="w-full rounded-xl bg-white px-3 py-2 text-sm text-gray-800 ring-1 ring-black/10 focus:outline-none"
                >
                  <option value="">All categories</option>
                  {filterOptions.categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            )}

            {filterOptions.brands.length > 0 && (
              <div>
                <p className="text-xs text-gray-500 mb-1">Brand</p>
                <select
                  value={config.brand}
                  onChange={(e) => patch("brand", e.target.value)}
                  className="w-full rounded-xl bg-white px-3 py-2 text-sm text-gray-800 ring-1 ring-black/10 focus:outline-none"
                >
                  <option value="">All brands</option>
                  {filterOptions.brands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            )}

            <div>
              <p className="text-xs text-gray-500 mb-1">Stock status</p>
              <div className="flex gap-2">
                {["all", "normal", "low"].map((s) => (
                  <Pill key={s} active={config.stock_status === s} onClick={() => patch("stock_status", s)}>
                    {s === "all" ? "All" : s === "low" ? "Low stock" : "Normal"}
                  </Pill>
                ))}
              </div>
            </div>
          </div>

          {status === "creating" && (
            <div className="flex items-center gap-3 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700 ring-1 ring-blue-200">
              <svg className="animate-spin h-4 w-4 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
              </svg>
              Generating export…
            </div>
          )}

          {status === "ready" && (
            <div className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700 ring-1 ring-green-200">
              ✓ Download started
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600 ring-1 ring-red-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 px-5 py-4 border-t border-gray-200 flex-shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 rounded-xl bg-white py-2.5 text-sm font-semibold text-gray-700 ring-1 ring-black/10 hover:bg-gray-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={startExport}
            disabled={status === "creating" || config.columns.length === 0}
            className="flex-[2] rounded-xl bg-primary py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {status === "creating" ? "Generating…" : status === "ready" ? "Export again" : "Export"}
          </button>
        </div>
      </div>
    </>
  );
}