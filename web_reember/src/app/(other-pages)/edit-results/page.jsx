"use client";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function EditResults() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawVideoId = searchParams.get("video_id");
  const rawSessionId = searchParams.get("session_id");
  const videoId = rawVideoId ? decodeURIComponent(rawVideoId) : null;
  const sessionId = rawSessionId ? decodeURIComponent(rawSessionId) : null;
  const API_BASE = process.env.NEXT_PUBLIC_API_URL;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        const key = videoId
          ? `process_result_${videoId}`
          : sessionId
            ? `process_result_session_${sessionId}`
            : "process_result_latest";

        const raw = sessionStorage.getItem(key) || sessionStorage.getItem("process_result_latest");

        if (!raw) {
          setError("No results found. Please upload a video first.");
          setLoading(false);
          return;
        }

        const data = JSON.parse(raw);
        if (data?.session_id) setActiveSessionId(data.session_id);
        else if (sessionId) setActiveSessionId(sessionId);

        const summary = data?.match_summary || [];
        if (summary.length === 0) {
          setItems([]);
          setLoading(false);
          return;
        }

        const barcodes = summary.map((i) => i.sku_barcode);
        const res = await fetch(`${API_BASE}/api/products/by-barcodes?barcodes=${barcodes.join(",")}`, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include"
        });

        let catalogMap = {};
        if (res.ok) {
          const catalog = await res.json();
          const catalogItems = Array.isArray(catalog) ? catalog : (catalog?.results || []);
          if (Array.isArray(catalogItems)) {
            catalogItems.forEach((p) => { catalogMap[p.barcode] = p; });
          }
        } else {
          console.warn(`[EditResults] Failed to fetch products: ${res.status}, using detected data only`);
        }

        const merged = summary.map((item, i) => ({
          id: String(i),
          name: catalogMap[item.sku_barcode]?.name || item.item_name || `Unknown (${item.sku_barcode})`,
          sku: item.sku_barcode,
          stockBefore: catalogMap[item.sku_barcode]?.current_stock ?? 0,
          quantity: item.matched_quantity || 0,
          isNew: !catalogMap[item.sku_barcode],
          editableName: !catalogMap[item.sku_barcode] ? (item.item_name || `Unknown (${item.sku_barcode})`) : null, // Use detected name as default
          source: item.source || "barcode",
          brand: item.brand || "",
          category: item.category || "",
          cropImage: item.crop_image || null,
        }));

        setItems(merged);
      } catch (e) {
        console.error("[EditResults]", e);
        setError("Failed to load results.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [videoId, sessionId]);

  const handleQuantityChange = (index, newValue) => {
    const updated = [...items];
    updated[index].quantity = Math.max(0, parseInt(newValue) || 0);
    setItems(updated);
  };

  const handleNameChange = (index, newName) => {
    const updated = [...items];
    if (updated[index].isNew) {
      updated[index].editableName = newName;
      updated[index].name = newName; // Update display name too
    }
    setItems(updated);
  };

  const handleSave = async () => {
    if (!activeSessionId) {
      setError("Session not found");
      return;
    }
    setSaving(true);
    try {
      const itemsToApprove = items
        .filter(item => item.quantity > 0)
        .map(item => ({
          sku: item.sku,
          quantity: item.quantity,
          confidence: 1.0,
          name: item.isNew ? item.name : undefined, // Only include name for new items
          brand: item.brand || "",
          category: item.category || "",
        }));

      if (itemsToApprove.length === 0) {
        setError("Set quantities for at least one item.");
        setSaving(false);
        return;
      }

      const res = await fetch("/api/videos/items/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          session_id: activeSessionId,
          video_id: videoId,
          items: itemsToApprove
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to save");
        setSaving(false);
        return;
      }
      console.log("Saved:", data);
      alert("Saved successfully");
      router.push("/catalog");
    } catch (_e) {
      setError("Network error");
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 w-full mx-auto mt-5 px-4 max-w-3xl">
      <div className="flex flex-col gap-3">
        <div className="flex gap-4 items-center">
          <button onClick={() => router.back()} className="text-secondbrown text-sm">← Back</button>
          <h2 className="font-pbold text-secondbrown">Edit Items</h2>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl">{error}</div>}

      <div className="bg-white rounded-2xl shadow-sm overflow-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-300">
            <tr>
              {["#", "Image", "Item Name", "Brand", "Detected", "Qty to Add", "Source"].map((h) => (
                <th key={h} className="text-left px-5 py-3 text-xs font-psemibold text-secondbrown">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300">
            {loading ? (
              <tr><td colSpan={7} className="text-center py-4">Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-4 text-gray-400">No items</td></tr>
            ) : (
              items.map((item, i) => (
                <tr key={item.id} className="text-secondbrown">
                  <td className="px-5 py-3 text-xs">{i + 1}</td>
                  <td className="px-5 py-3 w-20">
                    <div className="w-16 h-16 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center border border-gray-200">
                      {item.cropImage ? (
                        <img
                          src={item.cropImage}
                          alt={item.name}
                          className="object-cover w-full h-full"
                        />
                      ) : (
                        <div className="text-center flex flex-col items-center justify-center gap-1">
                          <span className="text-[10px] text-gray-400">No image</span>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {item.isNew ? (
                      <input
                        type="text"
                        value={item.name || ""}
                        onChange={(e) => handleNameChange(i, e.target.value)}
                        placeholder="Enter item name"
                        className="w-full px-2 py-1 border border-orange-300 rounded bg-orange-50 text-secondbrown placeholder-orange-300 font-pmedium"
                      />
                    ) : (
                      <span className="font-pmedium">{item.name}</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-xs text-gray-600">{item.brand || "—"}</td>
                  <td className="px-5 py-3 text-xs">{item.quantity}</td>
                  <td className="px-5 py-3">
                    <input
                      type="number"
                      min="0"
                      value={item.quantity}
                      onChange={(e) => handleQuantityChange(i, e.target.value)}
                      className="w-16 px-2 py-1 border border-gray-300 rounded"
                    />
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-psemibold px-2 py-1 rounded-full ${item.source === 'barcode' ? 'bg-blue-100 text-blue-700' :
                      item.source === 'lut' ? 'bg-purple-100 text-purple-700' :
                        'bg-indigo-100 text-indigo-700'
                      }`}>
                      {item.source === 'barcode' ? 'Bar' :
                        item.source === 'lut' ? 'Items detect' :
                          'Both'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex gap-4">
        <button onClick={handleSave} disabled={loading || saving} className="flex-1 bg-primary text-white py-3 rounded-xl font-pmedium hover:opacity-90 disabled:opacity-50">
          {saving ? "Saving..." : "Save Changes"}
        </button>
        <button onClick={() => router.back()} className="flex-1 bg-white border-2 border-gray-300 text-secondbrown py-3 rounded-xl font-pmedium hover:opacity-90">
          Cancel
        </button>
      </div>
    </div>
  );
}
