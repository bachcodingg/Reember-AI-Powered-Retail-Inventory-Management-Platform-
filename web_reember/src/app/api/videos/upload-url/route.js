import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getVideosUrl, getAuthMeUrl } from "@/lib/backend";

const COOKIE_NAME = "auth_token";

async function getUserAuth() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return { token: null, userId: null };
  try {
    const res = await fetch(getAuthMeUrl(), {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { token, userId: null };
    const userId = data?.user?.sub || data?.user?.user_id || data?.user?.id || null;
    return { token, userId };
  } catch {
    return { token, userId: null };
  }
}

// POST /api/videos/upload-url
// Body: { file_name?, content_type? }
// Proxies to AppRunner POST /api/videos/upload-url with user_id injected server-side.
// Returns: { upload_url, s3_key, method, expires_in }
export async function POST(request) {
  const { token, userId } = await getUserAuth();
  if (!token) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  if (!userId) return NextResponse.json({ error: "Could not resolve user." }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch { body = {}; }

  const fileName = body?.file_name || body?.filename || "recording.mp4";
  const contentType = body?.content_type || body?.contentType || null;

  const appRunnerBody = { user_id: userId, file_name: fileName };
  if (contentType) appRunnerBody.content_type = contentType;

  let response;
  try {
    response = await fetch(`${getVideosUrl()}/upload-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(appRunnerBody),
    });
  } catch {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[videos/upload-url] AppRunner response:", response.status, payload);

  if (!response.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to get upload URL." },
      { status: response.status }
    );
  }

  return NextResponse.json(payload);
}