import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthMeUrl, getItemsUrl, getItemsSearchUrl } from "../../../lib/backend";

async function getUserId(token) {
  const res = await fetch(getAuthMeUrl(), {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store"
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.user?.sub || data?.user?.user_id || null;
}

/**
 * GET /api/barcode-match?q=text_search&barcode=barcode_number
 *
 * - ?barcode=123456 → searches items by barcode number via safe search API
 * - ?q=lamp → searches items by name
 * - no params → fetches all items and groups by name+brand+model
 */
export async function GET(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const userId = await getUserId(token);
  if (!userId) {
    return NextResponse.json({ error: "Could not resolve user." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") || "").trim().toLowerCase();
  const barcode = (searchParams.get("barcode") || "").trim();

  let items = [];

  try {
    // Use safe search API for both barcode and text searches
    const searchTerm = barcode || query;
    const url = searchTerm
      ? `${getItemsSearchUrl()}?user_id=${encodeURIComponent(userId)}&item_name=${encodeURIComponent(searchTerm)}`
      : `${getItemsUrl()}?uid=${encodeURIComponent(userId)}&limit=500`;

    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    items = data?.items || data?.results || [];
  } catch (_e) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  if (!Array.isArray(items)) items = [];

  // Group items by matching key
  const groupMap = {};
  for (const item of items) {
    const name = (item.item_name || item.name || "").trim().toLowerCase();
    const brand = (item.brand || "").trim().toLowerCase();
    const model = (item.model || "").trim().toLowerCase();
    const key = `${name}||${brand}||${model}`;

    if (!groupMap[key]) {
      groupMap[key] = {
        match_key: key,
        item_name: item.item_name || item.name || "Unknown",
        brand: item.brand || "",
        model: item.model || "",
        category: item.category || "",
        items: [],
      };
    }
    groupMap[key].items.push({
      id: item.id,
      item_name: item.item_name || item.name || "",
      brand: item.brand || "",
      model: item.model || "",
      price: item.price,
      currency: item.currency || "USD",
      count: item.count || 1,
      category: item.category || "",
      room_id: item.room_id || "",
      is_active: item.active ?? item.is_active ?? true,
    });
  }

  const groups = Object.values(groupMap)
    .map((g) => ({ ...g, match_count: g.items.length, total_quantity: g.items.reduce((sum, i) => sum + (i.count || 1), 0) }))
    .sort((a, b) => b.match_count - a.match_count);

  return NextResponse.json({
    groups,
    total_items: items.length,
    total_groups: groups.length,
    duplicates_found: groups.filter((g) => g.match_count > 1).length,
    searched_barcode: barcode || null,
  });
}
