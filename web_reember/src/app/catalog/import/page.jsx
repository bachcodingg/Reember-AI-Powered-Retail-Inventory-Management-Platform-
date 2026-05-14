"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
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
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white">
      <div className="flex items-center gap-3">
        {message}
        <button onClick={onClose}>✕</button>
      </div>
    </div>
  );
}

export default function ImportPage() {
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const router = useRouter();

  const [file, setFile] = useState(null);
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(false);

  const handleUpload = async () => {
    if (!file) {
      setToast("Please select CSV file");
      return;
    }

    try {
      setLoading(true);

      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(
        `${API_BASE}/api/products/import/`,
        {
          method: "POST",
          body: formData,
          credentials: "include",
        }
      );

      if (!res.ok) throw new Error("Upload failed");

      const data = await res.json();

      router.push(`/catalog/import/${data.job_id}`);

    } catch (err) {
      setToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-8">

      <Toast message={toast} onClose={() => setToast("")} />

      <Card>
        <label className="flex flex-col items-center gap-3 border border-dashed border-gray-300 rounded-2xl p-10 cursor-pointer hover:bg-gray-50">

          <Image src={icons.importIcon} width={28} height={28} alt="" />

          <div className="text-sm text-gray-600">
            {file ? file.name : "Click to upload CSV"}
          </div>

          <input
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => setFile(e.target.files[0])}
          />
        </label>

        <button
          onClick={handleUpload}
          disabled={loading}
          className="mt-6 w-full bg-primary text-white py-3 rounded-xl font-semibold"
        >
          {loading ? "Uploading..." : "Upload CSV"}
        </button>

      </Card>
    </div>
  );
}