"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import icons from "@/constants/icons";
import { useTopBarMenu } from "@/context/TopBarMenuContext";
import BarcodeScanner from "@/components/barcode-scanner";
import ExportModal from "@/components/ExportModal";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const STORE_ID = 1;

function Card({ children, className = "" }) {
  return (
    <section className={["w-full rounded-2xl bg-white shadow-sm ring-1 ring-black/5", className].join(" ")}>
      {children}
    </section>
  );
}

function StatusPill({ status }) {
  const isLow = String(status).toLowerCase().includes("low");
  return (
    <span className={["inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold", isLow ? "bg-primary text-white" : "bg-gray-100 text-gray-700 ring-1 ring-black/5"].join(" ")}>
      {status}
    </span>
  );
}

function IconBox({ imageUrl }) {
  if (imageUrl) {
    return (
      <div className="h-10 w-10 overflow-hidden rounded-lg ring-1 ring-gray-300">
        <img src={imageUrl} alt="" className="h-full w-full object-cover"
          onError={(e) => { e.currentTarget.style.display = "none"; }} />
      </div>
    );
  }
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-lg ring-1 ring-gray-300">
      <Image src={icons.image} alt="" width={18} height={18} />
    </div>
  );
}

function Corner({ pos }) {
  const common = "absolute h-6 w-6";
  const stroke = "border-[3px] border-gray-500";
  if (pos === "tl") return <div className={`${common} left-0 top-0 ${stroke} border-b-0 border-r-0 rounded-tl-xl`} />;
  if (pos === "tr") return <div className={`${common} right-0 top-0 ${stroke} border-b-0 border-l-0 rounded-tr-xl`} />;
  if (pos === "bl") return <div className={`${common} left-0 bottom-0 ${stroke} border-t-0 border-r-0 rounded-bl-xl`} />;
  return <div className={`${common} right-0 bottom-0 ${stroke} border-t-0 border-l-0 rounded-br-xl`} />;
}

// function ScanModal({ open, onClose, onDetected }) {
//   if (!open) return null;
//   return (
//     <>
//       <button className="fixed inset-0 z-40 bg-black/10" onClick={onClose} aria-label="Close scan modal" />
//       <div className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-4 shadow-xl ring-1 ring-black/10">
//         <div className="flex items-center justify-between">
//           <div className="text-sm font-semibold text-primary">Scan</div>
//           <button className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-50 ring-1 ring-black/10" onClick={onClose} aria-label="Close">
//             <span className="text-gray-800 text-base">✕</span>
//           </button>
//         </div>
//         <div className="mt-3 rounded-2xl bg-gray-100 p-4 ring-1 ring-black/5">
//           <div className="relative mx-auto aspect-square w-60 max-w-full rounded-2xl bg-white/40">
//             <Corner pos="tl" /><Corner pos="tr" /><Corner pos="bl" /><Corner pos="br" />
//           </div>
//           <div className="mt-3 text-center text-xs text-gray-600">Point your camera at a barcode</div>
//         </div>
//         <div className="mt-4 flex gap-2">
//           <button className="flex-1 rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-800 ring-1 ring-black/10" onClick={onClose}>Cancel</button>
//           <button className="flex-1 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white shadow-sm" onClick={() => { onDetected("SKU-001"); onClose(); }}>Simulate scan</button>
//         </div>
//       </div>
//     </>
//   );
// }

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

export default function CatalogPage() {
  const API_URL = `/api/products/list/`;

  const router = useRouter();
  const searchParams = useSearchParams();
  const { setMenuItems } = useTopBarMenu();

  const [query, setQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [scanOpen, setScanOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [flaggedItems, setFlaggedItems] = useState([]);
  const [scanTarget, setScanTarget] = useState(null);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [filter, setFilter] = useState("recently_edited"); // Default to recently edited
  const [refreshTrigger, setRefreshTrigger] = useState(0); // Force refetch when changed
  const firstMountRef = useRef(true); // Track if this is the first mount

  const pageSize = 20;

  // Detect refresh parameter from URL (when returning from edit)
  useEffect(() => {
    const refreshParam = searchParams.get("refresh");
    if (refreshParam) {
      console.log("[Catalog] Detected refresh parameter - triggering refetch");
      setRefreshTrigger(prev => prev + 1);
    }
    // Mark first mount as complete
    firstMountRef.current = false;
  }, [searchParams]);

  useEffect(() => { setPage(1); }, [query, filter]);

  // Add auto-polling to detect changes from video detection or other sources
  useEffect(() => {
    // Poll for updates every 30 seconds
    const pollInterval = setInterval(() => {
      setRefreshTrigger(prev => prev + 1);
    }, 30 * 1000);  // 30 seconds

    return () => clearInterval(pollInterval);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    const fetchProducts = async () => {
      try {
        setStatus("loading");

        let sort = "id";
        let order = "desc";
        let stockStatus = "all";

        switch (filter) {
          case "recently_edited":
            sort = "recently_edited";
            order = "desc";
            break;
          case "new_to_old":
            sort = "id";
            order = "desc";
            break;
          case "old_to_new":
            sort = "id";
            order = "asc";
            break;
          case "low_stock":
            stockStatus = "low";
            sort = "current_stock";
            order = "asc";
            break;
          case "out_of_stock":
            stockStatus = "out_of_stock";
            sort = "id";
            order = "desc";
            break;
        }

        const params = new URLSearchParams({
          search: query,
          page,
          page_size: pageSize,
          sort,
          order,
          ...(stockStatus !== "all" && { stock_status: stockStatus })
        });

        // Pass through _bypass_cache if present in URL
        const bypassCache = searchParams.get("_bypass_cache");
        if (bypassCache) {
          params.append("_bypass_cache", bypassCache);
        }

        const res = await fetch(
          `${API_URL}?${params}`,
          {
            signal: controller.signal,
            credentials: "include",
            cache: "no-store"
          }
        );

        if (!res.ok) throw new Error("Failed request");

        const data = await res.json();
        setTotalCount(data.count || 0);

        const mapped = (data.results || []).map((p, index) => {
          const imgs = p.reference_images || [];
          const primaryImg = imgs.find((img) => img.is_primary) || imgs[0];
          const imageUrl = primaryImg?.fetch_url || "";
          return {
            display_id: (page - 1) * pageSize + index + 1,
            id: p.id,
            name: p.name,
            sku: p.sku || p.barcode,
            barcode: p.barcode,
            stockLevel: p.current_stock ?? "-",
            notes: p.notes,
            status: p.current_stock <= p.low_stock_threshold ? "Low Stock" : "Normal",
            imageUrl,
          };
        });

        setRows(mapped);
        setStatus("ready");
      } catch (err) {
        if (err.name !== "AbortError") setStatus("error");
      }
    };

    fetchProducts();
    return () => controller.abort();
  }, [query, page, filter, refreshTrigger]);

  useEffect(() => {
    const fetchFlags = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/inventory/flags/unresolved/`, {
          credentials: "include"
        });
        if (!res.ok) return;
        const flags = await res.json();
        const barcodeFlags = flags.filter(f => f.flag_type === "needs_barcode");
        setFlaggedItems(barcodeFlags);
      } catch (_) { }
    };
    fetchFlags();
  }, []);

  const handleAssignBarcode = async (scannedBarcode) => {
    if (!scanTarget) return;
    try {
      const res = await fetch(
        `/api/inventory/flags/${scanTarget.flagId}/assign-barcode/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ barcode: scannedBarcode }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setToast(`Error: ${data.error}`);
        return;
      }
      setToast(`✓ Barcode ${scannedBarcode} assigned to ${scanTarget.productName}`);
      setFlaggedItems(prev => prev.filter(f => f.id !== scanTarget.flagId));
      setScanTarget(null);
      setScanModalOpen(false);
    } catch (_) {
      setToast("Network error assigning barcode");
    }
  };

  const handleExport = () => {
    const params = new URLSearchParams({ search: query || "" });
    window.open(`${API_BASE}/api/products/export/?${params}`, "_blank");
    setToast("Export started");
  };

  useEffect(() => {
    setMenuItems([
      { label: "Add new", icon: icons.addIcon, onPress: () => router.push("/catalog/new") },
      { label: "Import", icon: icons.importIcon, onPress: () => router.push("/catalog/import") },
      { label: "Refresh", icon: icons.refreshIcon || icons.syncIcon, onPress: () => setRefreshTrigger(prev => prev + 1) },
      { label: "Export", icon: icons.exportIcon, onPress: () => setExportOpen(true) },
      { label: "Settings", icon: icons.settings, onPress: () => (window.location.href = "/account-settings") },
    ]);
    return () => setMenuItems([]);
  }, [setMenuItems, router]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // const filtered = useMemo(() => {
  //   const q = query.trim().toLowerCase();
  //   if (!q) return rows;
  //   return rows.filter((r) => {
  //     const hay = [r.id, r.name, r.sku, r.barcode, r.notes, r.status].filter(Boolean).join(" ").toLowerCase();
  //     return hay.includes(q);
  //   });
  // }, [rows, query]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const goToItem = (id) => { router.push(`/catalog/${encodeURIComponent(id)}`); };

  return (
    <div className="flex flex-col gap-8 w-full max-w-5xl mx-auto">
      <Toast message={toast} onClose={() => setToast("")} />

      <div className="flex items-center gap-3">
        <div className="flex flex-1 items-center gap-2 rounded-full bg-white px-4 py-2 ring-1 ring-black/10">
          <Image src={icons.searchIcon} alt="Search" width={18} height={18} />
          <input value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="search SKU or scan barcode"
            className="w-full bg-transparent text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none" />
        </div>
        <button type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white ring-1 ring-black/10"
          title="Scan barcode" onClick={() => setScanOpen(true)} aria-label="Scan barcode">
          <Image src={icons.scanIcon} alt="Scan" width={18} height={18} />
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { value: "recently_edited", label: "Recently Edited" },
          { value: "all", label: "All" },
          { value: "new_to_old", label: "Newest" },
          { value: "old_to_new", label: "Oldest" },
          { value: "low_stock", label: "Low Stock" },
          { value: "out_of_stock", label: "Out of Stock" },
        ].map((option) => (
          <button
            key={option.value}
            onClick={() => setFilter(option.value)}
            className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              filter === option.value
                ? "bg-primary text-white ring-1 ring-primary"
                : "bg-white text-gray-700 ring-1 ring-black/10 hover:bg-gray-50"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {flaggedItems.length > 0 && (
        <div className="w-full rounded-2xl bg-orange-50 border border-orange-200 px-4 py-3 flex flex-col gap-2">
          <div className="text-sm font-semibold text-orange-700">
            {flaggedItems.length} item{flaggedItems.length > 1 ? "s" : ""} need a barcode
          </div>
          {flaggedItems.map(flag => (
            <div key={flag.id} className="flex items-center justify-between bg-white rounded-xl px-3 py-2 border border-orange-100">
              <div className="flex flex-col">
                <span className="text-sm font-medium text-gray-800">Product #{flag.product_id}</span>
                <span className="text-xs text-gray-500">{flag.description}</span>
              </div>
              <button
                onClick={() => {
                  setScanTarget({
                    flagId: flag.id,
                    productId: flag.product_id,
                    productName: `Product #${flag.product_id}`
                  });
                  setScanModalOpen(true);
                }}
                className="ml-3 flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
              >
                Scan barcode
              </button>
            </div>
          ))}
        </div>
      )}


      {scanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
          <div className="bg-white rounded-2xl p-4 shadow-lg w-[90vw] max-w-md">
            <h3 className="text-sm font-semibold text-primary mb-2">Scan Barcode</h3>
            <BarcodeScanner
              open={scanOpen}
              onClose={() => setScanOpen(false)}
              onDetected={(code) => {
                const clean = code.replace(/[^\x20-\x7E]/g, "").trim();
                console.log("Raw scanned value:", JSON.stringify(code));
                setPage(1);
                console.log("SKU:", code);
                const normalized = clean.trim().toLowerCase();
                setQuery(normalized);
                // setScanOpen(false); 
                setToast(`Scanned: ${code}`);
              }}
            />
            <button
              className="mt-3 w-full rounded-lg bg-gray-100 py-2 text-sm font-semibold"
              onClick={() => setScanOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {scanModalOpen && scanTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
          <div className="bg-white rounded-2xl p-4 shadow-lg w-[90vw] max-w-md">
            <h3 className="text-sm font-semibold text-primary mb-1">Assign barcode</h3>
            <p className="text-xs text-gray-500 mb-3">
              Scanning for: <strong>{scanTarget.productName}</strong>
            </p>
            <BarcodeScanner 
              open={scanModalOpen}
              onClose={() => { setScanModalOpen(false); setScanTarget(null); }}
              onDetected={handleAssignBarcode}
            />
            <button
              className="mt-3 w-full rounded-lg bg-gray-100 py-2 text-sm font-semibold"
              onClick={() => { setScanModalOpen(false); setScanTarget(null); }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <Card className="min-w-[720px]">
          <div className="grid grid-cols-[60px_64px_1.4fr_120px_1fr_140px] gap-2 border-b border-gray-200 px-4 py-3 text-xs font-semibold text-primary">
            <div>ID</div><div></div><div>Name</div><div>Stock level</div><div>Notes</div>
            <div className="text-right">Status</div>
          </div>

          {status === "loading" && <div className="px-4 py-6 text-sm text-gray-600">Loading...</div>}
          {status === "error" && <div className="px-4 py-6 text-sm text-gray-600">Failed to load catalog.</div>}
          {status === "ready" && rows.length === 0 && (
            <div className="px-4 py-6 text-sm text-gray-600">No items.</div>
          )}
          {status === "ready" && rows.map((r) => (
            <button key={r.id} type="button" onClick={() => goToItem(r.id)}
              className="grid w-full grid-cols-[60px_64px_1.4fr_120px_1fr_140px] items-center gap-2 border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-gray-50 cursor-pointer">
              <div className="text-gray-700">{r.display_id}</div>
              <div><IconBox imageUrl={r.imageUrl} /></div>
              <div className="font-medium text-gray-800">{r.name}</div>
              <div className="text-gray-700">{r.stockLevel}</div>
              <div className="truncate text-gray-600">{r.notes || "-"}</div>
              <div className="flex justify-end"><StatusPill status={r.status || "Normal"} /></div>
            </button>
          ))}
        </Card>
      </div>

      {totalPages >= 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button disabled={page === 1} onClick={() => setPage(page - 1)} className="px-3 py-1 rounded bg-gray-100 disabled:opacity-40">Prev</button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <button key={p} onClick={() => setPage(p)} className={`px-3 py-1 rounded ${page === p ? "bg-primary text-white" : "bg-gray-100"}`}>{p}</button>
          ))}
          <button disabled={page === totalPages} onClick={() => setPage(page + 1)} className="px-3 py-1 rounded bg-gray-100 disabled:opacity-40">Next</button>
        </div>
      )}

      <div className="flex items-center text-sm text-gray-600 justify-center">Page {page} of {totalPages}</div>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        storeId={STORE_ID}
        currentSearch={query}
      />
    </div>
  );
}