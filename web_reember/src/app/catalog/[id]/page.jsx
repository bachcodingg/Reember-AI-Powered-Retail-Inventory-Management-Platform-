"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import icons from "@/constants/icons";
import { useTopBarMenu } from "@/context/TopBarMenuContext";

const FLAG_TYPES = [
  "Missing Barcode",
  "Duplicate SKU",
  "Ambiguous Detection",
  "Wrong Price",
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
    <div className="fixed right-4 top-4 z-50 rounded-xl bg-black px-4 py-3 text-sm text-white shadow-lg">
      <div className="flex items-center gap-3">
        <span>{message}</span>
        <button type="button" className="rounded-md bg-white/10 px-2 py-1 text-xs" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

function StatusBadge({ quantity }) {
  const stock = Number(quantity ?? 0);
  const isLow = stock <= 10;
  return (
    <span className={["inline-flex rounded-full px-3 py-1 text-sm font-semibold", isLow ? "bg-orange-500 text-white" : "bg-gray-100 text-slate-700"].join(" ")}>
      {isLow ? "Low Stock" : "Normal"}
    </span>
  );
}

function ReferenceImagesGallery({ productId }) {
  const [images, setImages] = useState([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef(null);

  async function fetchImages() {
    setLoadingImages(true);
    try {
      const res = await fetch(`/api/inventory/products/${productId}/reference-images/`, { cache: "no-store", credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch images");
      const data = await res.json();
      setImages(data);
      const primaryIndex = data.findIndex((img) => img.is_primary);
      setSelectedIndex(primaryIndex > 0 ? primaryIndex : 0);
    } catch (err) {
      console.error("Reference images:", err);
    } finally {
      setLoadingImages(false);
    }
  }

  useEffect(() => {
    if (!productId) return;
    fetchImages();
  }, [productId]);

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    try {
      const path = `reference-images/product_${productId}/${Date.now()}_${file.name}`;
      const formData = new FormData();
      formData.append("file", file);
      formData.append("path", path);
      formData.append("content_type", file.type || "image/jpeg");
      const uploadRes = await fetch("/api/media/examples/image-upload", { method: "POST", body: formData, credentials: "include" });
      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({}));
        throw new Error(err?.error || "Upload failed");
      }
      const { key } = await uploadRes.json();
      const regRes = await fetch(`/api/inventory/products/${productId}/reference-images/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_path: key || path }),
      });
      if (!regRes.ok) throw new Error("Failed to save image");
      await fetchImages();
    } catch (err) {
      console.error(err);
      setUploadError("Image upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete() {
    if (!images[selectedIndex]) return;
    if (!confirm("Delete this image?")) return;
    const imageId = images[selectedIndex].image_id;
    try {
      const res = await fetch(`/api/inventory/reference-images/${imageId}/delete/`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Failed to delete image");
      await fetchImages();
    } catch (err) {
      console.error(err);
      setUploadError("Image delete failed.");
    }
  }

  if (loadingImages) {
    return (
      <div className="flex h-32 w-32 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
        Loading...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="h-32 w-32 overflow-hidden rounded-2xl ring-1 ring-black/5 bg-slate-50 flex items-center justify-center">
        {images.length === 0 ? (
          <span className="text-sm text-slate-400">No image</span>
        ) : (
          <img src={images[selectedIndex]?.fetch_url} alt="Reference" className="h-full w-full object-cover" />
        )}
      </div>
      {images.length > 1 && (
        <div className="flex gap-1 flex-wrap">
          {images.map((img, i) => (
            <button
              key={img.image_id}
              onClick={() => setSelectedIndex(i)}
              className={["h-9 w-9 overflow-hidden rounded-lg ring-2 transition", i === selectedIndex ? "ring-orange-500" : "ring-transparent opacity-50 hover:opacity-100"].join(" ")}
            >
              <img src={img.fetch_url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <label className={["flex w-32 cursor-pointer items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-white transition", uploading ? "bg-orange-300 cursor-not-allowed" : "bg-orange-500 hover:bg-orange-600"].join(" ")}>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} disabled={uploading} />
        {uploading ? "Uploading…" : "+ Upload Image"}
      </label>
      {images.length > 0 && (
        <button
          type="button"
          onClick={handleDelete}
          className="w-32 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-500 transition hover:bg-red-100"
        >
          Delete
        </button>
      )}
      {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
    </div>
  );
}

function FlagsSection({ productId }) {
  const [flags, setFlags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [flagType, setFlagType] = useState(FLAG_TYPES[0]);
  const [description, setDescription] = useState("");
  const [adding, setAdding] = useState(false);

  async function fetchFlags() {
    setLoading(true);
    try {
      const res = await fetch(`/api/inventory/products/${productId}/flags/`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setFlags(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!productId) return;
    fetchFlags();
  }, [productId]);

  async function handleAddFlag() {
    setAdding(true);
    try {
      const res = await fetch(`/api/inventory/products/${productId}/flags/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flag_type: flagType, description }),
      });
      if (!res.ok) throw new Error();
      setDescription("");
      await fetchFlags();
    } catch (err) {
      console.error(err);
    } finally {
      setAdding(false);
    }
  }

  async function handleResolve(flagId) {
    try {
      const res = await fetch(`/api/inventory/flags/${flagId}/resolve/`, { method: "PATCH", credentials: "include" });
      if (!res.ok) throw new Error();
      await fetchFlags();
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="mt-8">
      <h3 className="mb-3 text-2xl font-bold text-orange-500">Flags</h3>
      <div className="mb-4 flex flex-wrap gap-2 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-500">Flag Type</label>
          <select
            value={flagType}
            onChange={(e) => setFlagType(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:outline-none"
          >
            {FLAG_TYPES.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1 flex-1">
          <label className="text-xs font-semibold text-slate-500">Description (optional)</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add details..."
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={handleAddFlag}
          disabled={adding}
          className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
        >
          {adding ? "Adding..." : "+ Add Flag"}
        </button>
      </div>
      {loading ? (
        <p className="text-sm text-slate-400">Loading flags...</p>
      ) : flags.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-slate-500">
          No flags for this product.
        </div>
      ) : (
        <div className="space-y-3">
          {flags.map((flag) => (
            <div
              key={flag.id}
              className={["flex items-start justify-between rounded-xl border px-4 py-3", flag.is_resolved ? "border-green-200 bg-green-50" : "border-orange-200 bg-orange-50"].join(" ")}
            >
              <div>
                <p className="text-sm font-semibold text-slate-700">{flag.flag_type}</p>
                {flag.description && <p className="text-xs text-slate-500 mt-1">{flag.description}</p>}
                <p className="text-xs text-slate-400 mt-1">
                  {flag.is_resolved ? "✅ Resolved" : "⚠️ Unresolved"} · {new Date(flag.created_at).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleResolve(flag.id)}
                className={["ml-4 rounded-lg px-3 py-1 text-xs font-semibold transition", flag.is_resolved ? "bg-slate-200 text-slate-600 hover:bg-slate-300" : "bg-green-500 text-white hover:bg-green-600"].join(" ")}
              >
                {flag.is_resolved ? "Unresolve" : "Resolve"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NotesSection({ productId }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState("");

  async function fetchNotes() {
    setLoading(true);
    try {
      const res = await fetch(`/api/inventory/products/${productId}/notes/`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setNotes(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!productId) return;
    fetchNotes();
  }, [productId]);

  async function handleAddNote() {
    if (!content.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/inventory/products/${productId}/notes/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error();
      setContent("");
      await fetchNotes();
    } catch (err) {
      console.error(err);
    } finally {
      setAdding(false);
    }
  }

  async function handleEditNote(noteId) {
    try {
      const res = await fetch(`/api/inventory/notes/${noteId}/`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editContent }),
      });
      if (!res.ok) throw new Error();
      setEditingId(null);
      await fetchNotes();
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDeleteNote(noteId) {
    if (!confirm("Delete this note?")) return;
    try {
      const res = await fetch(`/api/inventory/notes/${noteId}/`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error();
      await fetchNotes();
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="mt-8">
      <h3 className="mb-3 text-2xl font-bold text-orange-500">Notes</h3>
      {loading ? (
        <p className="text-sm text-slate-400">Loading notes...</p>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-slate-500 mb-4">
          No notes yet. Add one below.
        </div>
      ) : (
        <div className="space-y-3 mb-4">
          {notes.map((note) => (
            <div key={note.id} className="rounded-xl border border-slate-200 px-4 py-3">
              {editingId === note.id ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none"
                    rows={2}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditNote(note.id)}
                      className="rounded-lg bg-orange-500 px-3 py-1 text-xs font-semibold text-white hover:bg-orange-600"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm text-slate-700">{note.content}</p>
                    <p className="text-xs text-slate-400 mt-1">{new Date(note.created_at).toLocaleDateString()}</p>
                  </div>
                  <div className="flex gap-2 ml-4">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(note.id);
                        setEditContent(note.content);
                      }}
                      className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note.id)}
                      className="rounded-lg bg-red-50 px-3 py-1 text-xs font-semibold text-red-500 hover:bg-red-100"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-end">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write a note..."
          rows={2}
          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAddNote}
          disabled={adding || !content.trim()}
          className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
        >
          {adding ? "Adding..." : "+ Add Note"}
        </button>
      </div>
    </div>
  );
}

export default function CatalogDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id;

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  const { setMenuItems } = useTopBarMenu();

  useEffect(() => {
    let active = true;

    async function loadProduct() {
      if (!id) return;
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/products/${id}/`, { cache: "no-store", credentials: "include" });
        if (!res.ok) throw new Error(`Failed to load product detail (${res.status})`);
        const data = await res.json();
        if (!active) return;
        const loadedProduct = data.rows?.[0];
        setProduct(loadedProduct);
      } catch (err) {
        if (!active) return;
        console.error(err);
        setError("Failed to load item details.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProduct();
    return () => {
      active = false;
    };
  }, [id]);

  const handleDelete = async () => {
    if (!window.confirm("Are you sure you want to delete this product?")) return;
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
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!id) return;
    setMenuItems([
      { label: "Edit", icon: icons.editIcon, onPress: () => router.push(`/catalog/${id}/edit`) },
      { label: "Add Note", icon: icons.flagIcon, onPress: () => setToast("Scroll down to add a note!") },
      { label: "Duplicate", icon: icons.duplicateIcon, onPress: () => setToast("Duplicate (UI only)") },
      { label: "Delete", icon: icons.deleteIcon, danger: true, onPress: handleDelete },
    ]);
    return () => setMenuItems([]);
  }, [id, product, router, setMenuItems]);

  const mapped = useMemo(() => {
    if (!product) return null;
    return {
      id: product.id,
      name: product.name || "-",
      sku: product.barcode || product.sku || "-",
      quantity: product.current_stock ?? "-",
      lastChange: "-",
      brand: product.brand || "-",
      category: product.category || "-",
      packSize: product.pack_size || "-",
      notes: product.notes || "-",
      history: [],
    };
  }, [product]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <Card><p className="text-slate-500">Loading item details...</p></Card>
      </div>
    );
  }

  if (error || !mapped) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <Card><p className="text-red-500">{error || "Item not found."}</p></Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Toast message={toast} onClose={() => setToast("")} />
      <Card>
        <div className="grid gap-6 md:grid-cols-[140px_1fr]">
          <div className="flex items-start justify-center">
            <ReferenceImagesGallery productId={mapped.id} />
          </div>
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="mb-1 text-sm text-slate-400">ID {mapped.id}</p>
                <h2 className="text-3xl font-bold text-orange-500">{mapped.name}</h2>
              </div>
              <StatusBadge quantity={mapped.quantity} />
            </div>
            <div className="space-y-2 text-slate-700">
              <p><span className="font-semibold">SKU:</span> {mapped.sku}</p>
              <p><span className="font-semibold">Quantity:</span> {mapped.quantity}</p>
              <p><span className="font-semibold">Last changes:</span> {mapped.lastChange}</p>
              <p><span className="font-semibold">Brand:</span> {mapped.brand}</p>
              <p><span className="font-semibold">Category:</span> {mapped.category}</p>
              <p><span className="font-semibold">Pack size:</span> {mapped.packSize}</p>
              <p><span className="font-semibold">Notes:</span> {mapped.notes}</p>
            </div>
          </div>
        </div>

        <FlagsSection productId={mapped.id} />
        <NotesSection productId={mapped.id} />

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            className="rounded-xl bg-slate-100 px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-200"
            onClick={() => router.back()}
          >
            Back
          </button>
          <button
            type="button"
            className="rounded-xl bg-orange-500 px-4 py-2 font-medium text-white transition hover:bg-orange-600"
            onClick={() => router.push(`/catalog/${id}/edit`)}
          >
            Edit Item
          </button>
        </div>
      </Card>
    </div>
  );
}