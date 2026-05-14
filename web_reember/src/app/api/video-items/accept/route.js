import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getVideoItemsAcceptUrl } from "../../../../lib/backend";

export async function POST(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body = {};
  try { body = await request.json(); } catch (_e) { body = {}; }

  const videoId = body?.video_id;
  if (!videoId) {
    return NextResponse.json({ error: "video_id is required." }, { status: 400 });
  }

  let backendResponse;
  try {
    backendResponse = await fetch(getVideoItemsAcceptUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ video_id: videoId }),
      cache: "no-store"
    });
  } catch (_error) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await backendResponse.json().catch(() => ({}));
  if (!backendResponse.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to accept items." },
      { status: backendResponse.status }
    );
  }

  return NextResponse.json(payload, { status: 200 });
}
