import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getVideoItemsUrl } from "../../../lib/backend";

export async function GET(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get("video_id");
  if (!videoId) {
    return NextResponse.json({ error: "video_id is required." }, { status: 400 });
  }

  let backendResponse;
  try {
    backendResponse = await fetch(
      `${getVideoItemsUrl()}?video_id=${encodeURIComponent(videoId)}`,
      { cache: "no-store" }
    );
  } catch (_error) {
    return NextResponse.json(
      { error: "Could not reach backend." },
      { status: 502 }
    );
  }

  const payload = await backendResponse.json().catch(() => ({}));
  if (!backendResponse.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to fetch items." },
      { status: backendResponse.status }
    );
  }

  return NextResponse.json(payload, { status: 200 });
}
