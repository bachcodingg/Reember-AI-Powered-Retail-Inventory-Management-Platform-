"use client";

import { useState, useEffect } from "react";
import ScanModal from "./barcode-scanner";

const STATUS = {
  true: { label: "Active", color: "#059669" },
  false: { label: "Inactive", color: "#d97706" },
};

function MatchGroup({ group }) {
  const [expanded, setExpanded] = useState(group.match_count > 1);
  const isDuplicate = group.match_count > 1;

  return (
    <div style={{
      border: `1px solid ${isDuplicate ? "#fbbf24" : "#e5e7eb"}`,
      borderRadius: "12px", padding: "0.9rem", marginBottom: "0.65rem",
      background: isDuplicate ? "#fffbeb" : "#fff",
    }}>
      <div onClick={() => setExpanded(!expanded)} style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <span style={{ fontWeight: 600 }}>{group.item_name}</span>
          {group.brand ? <span style={{ color: "#6b7280", marginLeft: "0.5rem", fontSize: "0.85rem" }}>by {group.brand}</span> : null}
          {group.model ? <span style={{ color: "#9ca3af", marginLeft: "0.4rem", fontSize: "0.82rem" }}>({group.model})</span> : null}
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          {isDuplicate ? (
            <span style={{ padding: "0.2rem 0.6rem", borderRadius: "20px", fontSize: "0.78rem", fontWeight: 600, background: "#fef3c7", color: "#92400e" }}>
              {group.match_count} matches
            </span>
          ) : (
            <span style={{ padding: "0.2rem 0.6rem", borderRadius: "20px", fontSize: "0.78rem", fontWeight: 600, background: "#f3f4f6", color: "#6b7280" }}>unique</span>
          )}
          {group.category ? <span style={{ padding: "0.2rem 0.6rem", borderRadius: "20px", fontSize: "0.78rem", background: "#ede9fe", color: "#6d28d9" }}>{group.category}</span> : null}
          <span style={{ fontSize: "0.85rem", color: "#9ca3af" }}>{expanded ? "▲" : "▼"}</span>
        </div>
      </div>
      <div style={{ fontSize: "0.82rem", color: "#6b7280", marginTop: "0.3rem" }}>
        Total quantity: {group.total_quantity}{isDuplicate ? ` across ${group.match_count} records` : ""}
      </div>
      {expanded ? (
        <div style={{ marginTop: "0.7rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.83rem" }}>
            <thead>
              <tr style={{ background: "#f9fafb", textAlign: "left" }}>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>ID</th>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>Name</th>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>Brand</th>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>Price</th>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>Qty</th>
                <th style={{ padding: "0.45rem", borderBottom: "1px solid #e5e7eb" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {group.items.map((item, i) => (
                <tr key={item.id || i}>
                  <td style={{ padding: "0.45rem", fontFamily: "monospace", fontSize: "0.75rem", color: "#9ca3af" }}>{item.id?.slice?.(0, 8) || "—"}...</td>
                  <td style={{ padding: "0.45rem", fontWeight: 500 }}>{item.item_name || "—"}</td>
                  <td style={{ padding: "0.45rem", color: "#6b7280" }}>{item.brand || "—"}</td>
                  <td style={{ padding: "0.45rem" }}>{item.price != null ? `${item.currency}${item.price}` : "—"}</td>
                  <td style={{ padding: "0.45rem", fontWeight: 600 }}>{item.count || 1}</td>
                  <td style={{ padding: "0.45rem", color: STATUS[item.is_active]?.color, fontWeight: 600 }}>{STATUS[item.is_active]?.label || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export default function BarcodeMatcher() {
  const [groups, setGroups] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [scannedBarcode, setScannedBarcode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState({ total_items: 0, total_groups: 0, duplicates_found: 0 });
  const [filter, setFilter] = useState("all");
  const [scannerOpen, setScannerOpen] = useState(false);

  async function fetchMatches({ query = "", barcode = "" } = {}) {
    setLoading(true);
    setError("");
    try {
      let url = "/api/barcode-match";
      if (barcode) {
        url += `?barcode=${encodeURIComponent(barcode)}`;
      } else if (query) {
        url += `?q=${encodeURIComponent(query)}`;
      }
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data?.error || "Failed."); return; }
      setGroups(data?.groups || []);
      setStats({
        total_items: data?.total_items || 0,
        total_groups: data?.total_groups || 0,
        duplicates_found: data?.duplicates_found || 0,
      });
    } catch (_e) { setError("Network error."); }
    finally { setLoading(false); }
  }

  useEffect(() => { fetchMatches(); }, []);

  function handleBarcodeDetected(code) {
    setScannedBarcode(code);
    setSearchQuery("");
    setFilter("all");
    fetchMatches({ barcode: code });
  }

  function handleSearch(e) {
    e.preventDefault();
    setScannedBarcode("");
    fetchMatches({ query: searchQuery });
  }

  function handleClear() {
    setSearchQuery("");
    setScannedBarcode("");
    setFilter("all");
    fetchMatches();
  }

  const filtered = groups.filter((g) => {
    if (filter === "duplicates") return g.match_count > 1;
    if (filter === "unique") return g.match_count === 1;
    return true;
  });

  return (
    <div>
      {/* Scanner trigger + modal */}
      <div style={{ border: "1px solid #e5e7eb", borderRadius: "12px", padding: "1rem", background: "#f8fafc", marginBottom: "1rem" }}>
        <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>Scan Barcode</h3>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
          <button onClick={() => setScannerOpen(true)} style={{ fontSize: "0.85rem", padding: "0.5rem 1rem", border: "none", borderRadius: "10px", background: "#111827", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            📹 Open Camera Scanner
          </button>
        </div>
        {/* Manual entry */}
        <form onSubmit={(e) => { e.preventDefault(); const code = searchQuery.trim(); if (code) { handleBarcodeDetected(code); } }} style={{ display: "flex", gap: "0.5rem" }}>
          <input
            type="text"
            value={scannedBarcode || ""}
            onChange={(e) => setScannedBarcode(e.target.value)}
            placeholder="Or type barcode number manually..."
            style={{ flex: 1, padding: "0.7rem 0.8rem", border: "1px solid #d1d5db", borderRadius: "10px", fontSize: "0.88rem" }}
          />
          <button type="button" disabled={!scannedBarcode?.trim()} onClick={() => handleBarcodeDetected(scannedBarcode.trim())} style={{ padding: "0.5rem 1rem", border: "none", borderRadius: "10px", background: "#111827", color: "#fff", fontWeight: 600, cursor: "pointer", fontSize: "0.85rem", opacity: scannedBarcode?.trim() ? 1 : 0.5 }}>
            Search
          </button>
        </form>
        {scannedBarcode ? (
          <div style={{ marginTop: "0.5rem", padding: "0.5rem 0.8rem", background: "#d1fae5", borderRadius: "8px", fontSize: "0.85rem", color: "#065f46" }}>
            Barcode: <strong style={{ fontFamily: "monospace" }}>{scannedBarcode}</strong>
          </div>
        ) : null}
      </div>

      {/* Camera scanner modal */}
      <ScanModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => handleBarcodeDetected(code)}
      />

      {/* Active search indicator */}
      {scannedBarcode ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.6rem 0.9rem", background: "#dbeafe", borderRadius: "8px", marginBottom: "0.8rem", fontSize: "0.88rem" }}>
          <span>Results for barcode: <strong style={{ fontFamily: "monospace" }}>{scannedBarcode}</strong></span>
          <button onClick={handleClear} style={{ fontSize: "0.8rem", padding: "0.3rem 0.7rem", background: "#e5e7eb", border: "none", borderRadius: "8px", cursor: "pointer" }}>Clear</button>
        </div>
      ) : null}

      {/* Stats */}
      <div style={{ display: "flex", gap: "1.2rem", marginBottom: "1rem", padding: "0.8rem 1rem", background: "#f8fafc", borderRadius: "10px", flexWrap: "wrap", fontSize: "0.88rem" }}>
        <div><span style={{ color: "#6b7280" }}>Total Items:</span> <strong>{stats.total_items}</strong></div>
        <div><span style={{ color: "#6b7280" }}>Unique Products:</span> <strong>{stats.total_groups}</strong></div>
        <div><span style={{ color: "#6b7280" }}>Matched Groups:</span> <strong style={{ color: stats.duplicates_found > 0 ? "#d97706" : "#059669" }}>{stats.duplicates_found}</strong></div>
      </div>

      {/* Text search */}
      <form onSubmit={handleSearch} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.8rem" }}>
        <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Or search by item name..." style={{ flex: 1, padding: "0.7rem 0.8rem", border: "1px solid #d1d5db", borderRadius: "10px", fontSize: "0.96rem" }} />
        <button type="submit" disabled={loading} style={{ padding: "0.68rem 1rem", border: "none", borderRadius: "10px", background: "#111827", color: "#fff", fontWeight: 600, cursor: "pointer" }}>{loading ? "Searching..." : "Search"}</button>
        {(searchQuery || scannedBarcode) ? <button type="button" onClick={handleClear} style={{ padding: "0.68rem 1rem", background: "#e5e7eb", border: "none", borderRadius: "10px", cursor: "pointer", fontWeight: 600 }}>Clear</button> : null}
      </form>

      {/* Filter tabs */}
      <div style={{ display: "flex", gap: "0.4rem", marginBottom: "1rem" }}>
        {[
          { key: "all", label: `All (${groups.length})` },
          { key: "duplicates", label: `Matches (${groups.filter(g => g.match_count > 1).length})` },
          { key: "unique", label: `Unique (${groups.filter(g => g.match_count === 1).length})` },
        ].map((tab) => (
          <button key={tab.key} style={{ fontSize: "0.82rem", padding: "0.4rem 0.8rem", background: filter === tab.key ? "#111827" : "#e5e7eb", color: filter === tab.key ? "#fff" : "#111827", border: "none", borderRadius: "10px", cursor: "pointer", fontWeight: 600 }} onClick={() => setFilter(tab.key)}>{tab.label}</button>
        ))}
      </div>

      {/* Error */}
      {error ? <div style={{ color: "#b91c1c", fontSize: "0.92rem", marginBottom: "0.8rem" }}>{error}</div> : null}

      {/* Results */}
      {loading ? (
        <p style={{ color: "#6b7280" }}>Loading items...</p>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2rem" }}>
          <p style={{ color: "#6b7280" }}>{scannedBarcode ? `No items found matching "${scannedBarcode}".` : filter === "duplicates" ? "No matching items found." : "No items found."}</p>
        </div>
      ) : filtered.map((group) => <MatchGroup key={group.match_key} group={group} />)}
    </div>
  );
}
