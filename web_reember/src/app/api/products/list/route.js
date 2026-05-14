import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function GET(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  const { searchParams } = new URL(request.url);
  const query = searchParams.toString();

  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  const res = await fetch(`${API_BASE}/api/products/list/?${query}`, {
    headers,
    credentials: "include",
    cache: "no-store",
  });

  const data = await res.json();
  const results = data.results || [];

  const enriched = await Promise.all(
    results.map(async (product) => {
      try {
        const imgRes = await fetch(
          `${API_BASE}/api/inventory/products/${product.id}/reference-images/`,
          { headers, cache: "no-store" }
        );
        if (imgRes.ok) {
          const images = await imgRes.json();
          product.reference_images = images;
        }
      } catch (_) {}
      return product;
    })
  );

  return NextResponse.json(
    { ...data, results: enriched },
    { status: res.status }
  );
}