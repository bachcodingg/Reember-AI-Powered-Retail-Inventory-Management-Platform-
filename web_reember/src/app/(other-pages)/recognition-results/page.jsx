"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {[...Array(7)].map((_, i) => (
        <td key={i} className="px-5 py-3">
          <div className="h-3 bg-gray-200 rounded-full w-3/4" />
        </td>
      ))}
    </tr>
  );
}

export default function RecognitionResults() {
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
  const [selected, setSelected] = useState(null);
  const [approving, setApproving] = useState(false);
  const [storedSessionId, setStoredSessionId] = useState(null);
  const [isFinalized, setIsFinalized] = useState(false);

  // Load results from sessionStorage (new uploads) or from backend (historical sessions)
  useEffect(() => {
    const load = async () => {
      try {
        let summary = [];
        let usedSessionId = sessionId;

        // If we have a sessionId from URL, prioritize loading from backend (historical session)
        if (sessionId) {
          console.log("[RecognitionResults] Loading historical session from URL:", sessionId);
          const res = await fetch(`/api/sessions/${sessionId}/items`, {
            method: "GET",
            headers: { "Content-Type": "application/json" },
          });

          if (!res.ok) {
            setError("Failed to load session results.");
            return;
          }

          const data = await res.json();
          usedSessionId = sessionId;
          setStoredSessionId(usedSessionId);

          if (data?.status === 'finalized') {
            setIsFinalized(true);
            summary = data?.items || [];
          } else {
            // Draft session — items aren't saved to DB yet, check sessionStorage
            setIsFinalized(false);
            const key = `process_result_session_${sessionId}`;
            const raw = sessionStorage.getItem(key) || sessionStorage.getItem("process_result_latest");
            if (raw) {
              const stored = JSON.parse(raw);
              // Verify the stored data matches this session
              if (stored?.session_id === sessionId) {
                summary = stored?.match_summary || [];
              } else {
                summary = data?.items || []; // fallback to whatever DB has
              }
            } else {
              summary = data?.items || [];
            }
          }
        } else {
          // No sessionId in URL, try to get stored result from recent upload
          const key = videoId
            ? `process_result_${videoId}`
            : "process_result_latest";

          const raw =
            sessionStorage.getItem(key) ||
            sessionStorage.getItem("process_result_latest");

          if (raw) {
            const data = JSON.parse(raw);
            usedSessionId = data?.session_id || sessionId;
            summary = data?.match_summary || [];
            setStoredSessionId(usedSessionId);
            setIsFinalized(false);  // Recent uploads are never finalized yet
          } else {
            setError("No results found.");
            return;
          }
        }

        if (summary.length === 0) {
          setItems([]);
          return;
        }

        const barcodes = summary.map((i) => i.sku_barcode);

        const res = await fetch(`${API_BASE}/api/products/by-barcodes?barcodes=${barcodes.join(",")}`, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include"
        });

        if (!res.ok) {
          console.warn(`[RecognitionResults] Failed to fetch products: ${res.status}, proceeding with detected item info`);
          // Continue without product catalog info - use detected data directly
          const merged = summary.map((item, i) => ({
            id: String(i),
            name: item.item_name || `Unknown (${item.sku_barcode})`,
            sku: item.sku_barcode,
            stockBefore: 0,
            increased: item.matched_quantity || 0,
            isNew: true,
            source: item.source || "barcode",
            brand: item.brand || "",
            model: item.model || "",
            category: item.category || "",
            confidence: item.confidence || 1.0,
            cropImage: item.crop_image || null,
          }));
          setItems(merged);
          return;
        }

        const catalog = await res.json();
        const catalogItems = Array.isArray(catalog) ? catalog : (catalog?.results || []);

        if (!Array.isArray(catalogItems)) {
          console.warn("[RecognitionResults] Invalid catalog response format, using empty list");
          const merged = summary.map((item, i) => ({
            id: String(i),
            name: `Unknown (${item.sku_barcode})`,
            sku: item.sku_barcode,
            stockBefore: 0,
            increased: item.matched_quantity || 0,
            isNew: true,
          }));
          setItems(merged);
          return;
        }

        const catalogMap = {};
        catalogItems.forEach((p) => {
          const key = (p.barcode || "").trim();
          catalogMap[key] = p;
        });

        const merged = summary.map((item, i) => {
          const product = catalogMap[(item.sku_barcode || "").trim()];
          
          return {
            id: String(i),
            name: product?.name || item.item_name || `Unknown (${item.sku_barcode})`,
            sku: item.sku_barcode,
            stockBefore: product?.current_stock ?? 0,
            increased: item.matched_quantity || 0,
            isNew: !product,
            source: item.source || "barcode", // barcode, lut, or barcode+lut
            brand: item.brand || product?.brand || "",
            model: item.model || "",
            category: item.category || "",
            confidence: item.confidence || 1.0,
            cropImage: item.crop_image || null, // Add crop image
          };
        });

        setItems(merged);
      } catch (e) {
        console.error("[RecognitionResults] Error loading:", e);
        setError("Failed to load results.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [videoId, sessionId]);

  const handleApprove = async () => {
    if (!videoId && !sessionId) { router.push("/catalog"); return; }
    setApproving(true);
    try {
      // Get items from current display with enhanced metadata
      const itemsToApprove = items.map(item => ({
        sku: item.sku,
        quantity: item.increased,
        confidence: item.confidence || 1.0,
        name: item.name,
        brand: item.brand || "",
        model: item.model || "",
        category: item.category || ""
      }));

      const res = await fetch("/api/videos/items/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          session_id: storedSessionId || sessionId,
          video_id: videoId,
          items: itemsToApprove
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to approve.");
        return;
      }

      console.log("[approve] Success:", data);
      router.push(`/catalog?refresh=${Date.now()}&_bypass_cache=true`);
    } catch (_e) {
      setError("Network error approving items.");
    } finally {
      setApproving(false);
    }
  };
  const handleEdit = () => {
    const params = new URLSearchParams();
    if (videoId) params.set("video_id", videoId);
    if (storedSessionId) params.set("session_id", storedSessionId);
    router.push(`/edit-results?${params.toString()}`);
  };

  return (
    <div className="flex flex-col gap-8 w-full min-w-0 mx-auto mt-5 px-4 max-w-3xl">
      <div className="flex flex-col gap-3">
        <div className="flex gap-4 items-center justify-between">
          <div className="flex gap-4 items-center">
            <button
              type="button"
              onClick={() => router.push("/video-capturing")}
              className="flex items-center gap-2 text-secondbrown font-pmedium text-sm hover:opacity-70 transition bg-gray-100 cursor-pointer px-3 py-1 rounded-full w-fit"
            >
              <span className="text-lg">←</span>
            </button>
            <h2 className="text-m font-pbold text-secondbrown tracking-wide">Detected Items</h2>
          </div>
          {isFinalized && (
            <span className="inline-flex items-center gap-1 px-3 py-1 bg-green-100 text-green-700 text-xs font-psemibold rounded-full">
              ✓ Finalized
            </span>
          )}
        </div>
        {videoId && (
          <p className="text-xs font-isecondary text-secondbrown">
            Video <span className="font-psemibold">{videoId}</span>
          </p>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm font-pmedium px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm">
        <div className="overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-300 sticky top-0 z-10">
              <tr>
                {["#", "Image", "Item Name", "Brand", "Category", "Detected Qty", "Source"].map((h) => (
                  <th key={h} className="text-left px-5 py-3 font-psemibold text-secondbrown text-xs tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-300">
              {loading ? (
                [...Array(3)].map((_, i) => <SkeletonRow key={i} />)
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-gray-400 text-sm">
                    No items detected. Try uploading a clearer video.
                  </td>
                </tr>
              ) : (
                items.map((item, index) => (
                  <tr
                    key={item.id}
                    onClick={() => !isFinalized && setSelected(item.id)}
                    className={`transition text-secondbrown ${isFinalized ? 'opacity-75' : 'cursor-pointer'} ${selected === item.id ? "bg-primary/5" : "hover:bg-gray-50"
                      }`}
                  >
                    <td className="px-5 py-3 font-isecondary text-xs w-8">{index + 1}</td>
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
                    <td className="px-5 py-3 font-pmedium">
                      <div className="flex items-center gap-2">
                        <div className="flex flex-col gap-1">
                          <span className="font-pmedium">{item.name}</span>
                          {item.isNew && (
                            <span className="inline-flex items-center rounded-full bg-orange-100 text-orange-600 text-[10px] px-2 py-0.5 font-psemibold w-fit">
                              New Item
                            </span>
                          )}
                          <span className="text-xs text-gray-400 font-isecondary">{item.sku}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-gray-600">{item.brand || "—"}</td>
                    <td className="px-5 py-3 text-xs text-gray-600">{item.category || "—"}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-isecondary text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                        +{item.increased}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-xs font-psemibold px-2 py-1 rounded-full ${item.source === 'barcode' ? 'bg-blue-100 text-blue-700' :
                        item.source === 'lut' ? 'bg-purple-100 text-purple-700' :
                          'bg-indigo-100 text-indigo-700'
                        }`}>
                        {item.source === 'barcode' ? 'Barcode' :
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
      </div>

      <div className="h-px bg-gray-300 w-full" />

      {isFinalized ? (
        <div className="flex flex-col gap-5">
          <div className="bg-blue-50 border border-blue-200 text-blue-700 text-sm font-pmedium px-4 py-3 rounded-xl text-center">
            This session is finalized and cannot be modified
          </div>
          <button
            type="button"
            onClick={() => router.push("/video-capturing")}
            className="w-full rounded-xl min-h-[54px] flex justify-center items-center gap-2 bg-primary cursor-pointer transition-opacity duration-200 hover:opacity-90"
          >
            <span className="text-white font-pmedium text-sm">Back to Video Capturing</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <button
            type="button"
            onClick={handleApprove}
            disabled={loading || approving || items.length === 0}
            className="w-full rounded-xl min-h-[54px] flex justify-center items-center gap-2 bg-primary cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50"
          >
            <span className="text-white font-pmedium text-sm">
              {approving ? "Approving..." : "Approve"}
            </span>
          </button>

          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => router.push("/video-capturing")}
              className="w-full rounded-xl min-h-[54px] flex justify-center items-center gap-2 bg-white border-2 border-gray-300 cursor-pointer hover:opacity-90"
            >
              <span className="text-secondbrown font-pmedium text-sm">Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleEdit}
              disabled={loading || items.length === 0}
              className="w-full rounded-xl min-h-[54px] flex justify-center items-center gap-2 bg-secondary cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              <span className="text-white font-pmedium text-sm">Edit</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}