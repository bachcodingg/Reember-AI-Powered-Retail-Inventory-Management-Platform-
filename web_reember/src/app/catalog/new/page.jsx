"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import icons from "@/constants/icons";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function Card({ children, className = "" }) {
  return (
    <section className={["w-full rounded-2xl bg-white p-6", className].join(" ")}>
      {children}
    </section>
  );
}

function ImageUpload({ imageFiles, setImageFiles }) {
  const handleFiles = (e) => {
    const newFiles = Array.from(e.target.files).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImageFiles((prev) => [...prev, ...newFiles]);
  };

  const handleRemove = (index) => {
    setImageFiles((prev) => {
      URL.revokeObjectURL(prev[index].previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  return (
    <div className="flex gap-4 flex-wrap">
      {imageFiles.map(({ previewUrl }, i) => (
        <div key={i} className="relative h-28 w-28 rounded-2xl overflow-hidden ring-1 ring-gray-300 group">
          <img src={previewUrl} alt="" className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={() => handleRemove(i)}
            className="absolute top-1 right-1 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white text-xs"
          >
            ✕
          </button>
        </div>
      ))}
      <label className="flex h-28 w-28 cursor-pointer items-center justify-center rounded-2xl ring-1 ring-gray-300 bg-gray-50 text-gray-400 hover:bg-gray-100">
        <input type="file" multiple accept="image/*" className="hidden" onChange={handleFiles} />
        <Image src={icons.image} alt="Upload" width={22} height={22} />
      </label>
    </div>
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

async function uploadReferenceImage(productId, file) {
  const initRes = await fetch(
    `${API_BASE}/api/inventory/reference-images/upload-url/`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        filename: file.name,
        content_type: file.type || "image/jpeg",
      }),
    }
  );

  if (!initRes.ok) {
    const err = await initRes.json().catch(() => ({}));
    throw new Error(err?.error || `Failed to get upload URL (${initRes.status})`);
  }

  const { upload_url, path } = await initRes.json();
  if (!upload_url) throw new Error("No upload_url returned");

  const putRes = await fetch(upload_url, {
    method: "PUT",
    headers: { "Content-Type": file.type || "image/jpeg" },
    body: file,
  });

  if (!putRes.ok) throw new Error(`S3 upload failed (${putRes.status})`);

  const regRes = await fetch(
    `${API_BASE}/api/inventory/products/${productId}/reference-images/`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_path: path }),
    }
  );

  if (!regRes.ok) {
    const err = await regRes.json().catch(() => ({}));
    throw new Error(err?.error || `Failed to register image (${regRes.status})`);
  }

  return regRes.json();
}

export default function NewProductPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [barcode, setBarcode] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [packSize, setPackSize] = useState("");
  const [imageFiles, setImageFiles] = useState([]);
  const [toast, setToast] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!name || !barcode) {
      setToast("Please fill in all required fields");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/products/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          barcode,
          brand,
          category,
          pack_size: packSize,
          notes: "",
        }),
      });

      let newProduct;
      try {
        newProduct = await res.json();
      } catch {
        newProduct = {};
      }

      if (!res.ok) {
        throw new Error(newProduct?.error || "Failed to create product");
      }

      // FIX 1: Try to get ID directly first
      // If barcode already exists, backend does UPDATE and returns empty rows
      // so we fall back to fetching the product by barcode
      let newProductId = newProduct.id ?? newProduct.rows?.[0]?.id;

      if (!newProductId) {
        const fetchRes = await fetch(
          `${API_BASE}/api/products/list/?search=${encodeURIComponent(barcode)}`,
          { credentials: "include" }
        );
        if (fetchRes.ok) {
          const fetchData = await fetchRes.json();
          newProductId = fetchData.results?.[0]?.id;
        }
      }

      if (!newProductId) {
        throw new Error("Product was created but no ID was returned — images could not be uploaded.");
      }

      if (imageFiles.length > 0) {
        setToast("Uploading images…");
        const results = await Promise.allSettled(
          imageFiles.map(({ file }) => uploadReferenceImage(newProductId, file))
        );
        const failed = results.filter((r) => r.status === "rejected");
        if (failed.length > 0) {
          console.error("Some images failed:", failed);
          setToast(`Product saved, but ${failed.length} image(s) failed.`);
        } else {
          setToast("Product created successfully");
        }
      } else {
        setToast("Product created successfully");
      }

      imageFiles.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
      setName("");
      setBarcode("");
      setBrand("");
      setCategory("");
      setPackSize("");
      setImageFiles([]);

      router.push(`/catalog?search=${encodeURIComponent(barcode)}`);
    } catch (err) {
      setToast(err.message || "Failed to create product");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 max-w-2xl mx-auto">
      <Toast message={toast} onClose={() => setToast("")} />

      <Card>
        <div className="flex flex-col gap-4">
          <input
            type="text"
            placeholder="Product Name"
            className="w-full rounded-xl border border-gray-300 px-4 py-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            type="text"
            placeholder="Barcode"
            className="w-full rounded-xl border border-gray-300 px-4 py-2"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
          />
          <input
            type="text"
            placeholder="Brand"
            className="w-full rounded-xl border border-gray-300 px-4 py-2"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
          />
          <input
            type="text"
            placeholder="Category"
            className="w-full rounded-xl border border-gray-300 px-4 py-2"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <input
            type="text"
            placeholder="Pack Size"
            className="w-full rounded-xl border border-gray-300 px-4 py-2"
            value={packSize}
            onChange={(e) => setPackSize(e.target.value)}
          />
        </div>

        <div className="mt-6">
          <div className="text-sm font-medium text-gray-600 mb-2">Reference Images</div>
          <ImageUpload imageFiles={imageFiles} setImageFiles={setImageFiles} />
        </div>

        <button
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="mt-6 w-full rounded-xl bg-primary py-3 text-white font-semibold hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? "Saving…" : "Save Product"}
        </button>
      </Card>
    </div>
  );
}