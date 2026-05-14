import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const COOKIE_NAME = "auth_token";

const getLocalDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const getVideoItemsUrl = () => `${getLocalDjangoUrl()}/api/videos/items/`;

// GET /api/video/items?video_id=xxx
// Fetches detected items for a specific video (for editing)
export async function GET(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get("video_id");

  if (!videoId) {
    return NextResponse.json({ error: "video_id is required" }, { status: 400 });
  }

  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  try {
    const response = await fetch(`${getVideoItemsUrl()}?video_id=${encodeURIComponent(videoId)}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to fetch items" },
        { status: response.status }
      );
    }

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    console.error("[video/items] Error:", error);
    return NextResponse.json(
      { error: "Could not reach backend" },
      { status: 502 }
    );
  }
}
