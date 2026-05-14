"use client";

import React, { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function Card({ children, className = "" }) {
    return (
        <section className={["w-full rounded-2xl bg-white", className].join(" ")}>
            {children}
        </section>
    );
}

function Status({ ok }) {
    return (
        <span
            className={`px-2 py-1 text-xs rounded-full ${ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                }`}
        >
            {ok ? "Valid" : "Error"}
        </span>
    );
}

export default function ImportPreview({ params }) {
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    const { jobId } = use(params);
    const router = useRouter();

    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [applying, setApplying] = useState(false);

    useEffect(() => {

        const fetchPreview = async () => {

            const res = await fetch(`${API_BASE}/api/products/import/${jobId}/`, {
                credentials: "include",
            });

            const data = await res.json();

            setRows(data.rows || []);
            console.log(rows);
            setLoading(false);
        };

        fetchPreview();

    }, [jobId]);

    const applyImport = async () => {
        setApplying(true);

        const res = await fetch(
            `${API_BASE}/api/products/import/${jobId}/apply/`,
            {
                method: "POST",
                credentials: "include",

            }
        );

        if (res.ok) {
            router.push("/catalog");
        } else {
            setApplying(false);
        }
    };

    return (
        <div className="max-w-5xl mx-auto flex flex-col gap-8">
            <div className="text-xl font-semibold text-primary">Import Preview</div>
            <div className="text-sm text-gray-600 mb-2">Import Job ID: {jobId}</div>

            <div className="w-full overflow-x-auto">
                <Card className="min-w-[500px]">
                    <div className="grid grid-cols-[60px_1.5fr_1fr_1fr_1fr] gap-2 border-b border-gray-200 px-4 py-3 text-xs font-semibold text-primary">
                        <div>ID</div>
                        <div>Product Name</div>
                        <div>Category</div>
                        <div>Current Stock</div>
                        <div>Stock to Add</div>
                    </div>

                    {loading && <div className="px-4 py-6 text-sm text-gray-600">Loading preview...</div>}
                    {!loading && rows.length === 0 && (
                        <div className="px-4 py-6 text-sm text-gray-600">No items in this import.</div>
                    )}

                    {!loading &&
                        rows.map((r) => (
                            <button
                                key={r.id}
                                type="button"
                                className="grid w-full grid-cols-[60px_1.5fr_1fr_1fr_1fr] items-center gap-2 border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-gray-50 cursor-pointer"
                            >
                                <div className="text-gray-700">{r.id}</div>
                                <div className="font-medium text-gray-800 truncate">{r.name}</div>
                                <div className="text-gray-700 truncate">{r.category}</div>
                                <div className="">
                                    {r.catalog_stock !== null && r.catalog_stock !== undefined ? (
                                        <span className="inline-flex items-center gap-1 text-xs font-isecondary text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                                            {r.catalog_stock}
                                        </span>
                                    ) : (
                                        <span className="text-xs italic inline-flex items-center rounded-full bg-orange-100 text-orange-600 text-[10px] px-2 py-0.5 font-psemibold w-fit">New item</span>

                                        
                                    )}
                                </div>
                                <div className="">
                                    <span className="inline-flex items-center gap-1 text-xs font-isecondary text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                                        +{r.current_stock}
                                    </span>
                                </div>

                            </button>
                        ))}
                </Card>
            </div>

            <button
                onClick={applyImport}
                disabled={applying}
                className={`py-3 rounded-xl font-semibold transition ${
                    applying
                        // ? "bg-gray-300 text-gray-600 cursor-not-allowed"
                        ? "bg-primary text-white cursor-not-allowed"
                        : "bg-primary text-white hover:opacity-90"
                }`}
            >
                {applying ? (
                    <span className="flex items-center justify-center gap-2">
                        Applying import...
                    </span>
                ) : (
                    "Apply Import"
                )}
            </button>
        </div>
    );
}