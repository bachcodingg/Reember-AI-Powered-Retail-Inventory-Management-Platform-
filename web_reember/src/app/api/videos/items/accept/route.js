import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const COOKIE_NAME = "auth_token";

// Local Django backend
const getLocalDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const getAcceptDetectionsUrl = () => `${getLocalDjangoUrl()}/api/videos/items/accept/`;

// POST /api/videos/items/accept
// Body: { session_id, video_id, items: [...] }
// Forwards to Django to finalize detected items
export async function POST(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(getAcceptDetectionsUrl(), {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(body),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not reach detection service." },
      { status: 502 }
    );
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[videos/items/accept] Django response:", response.status,
    JSON.stringify(payload).slice(0, 200));

  if (!response.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to accept detections." },
      { status: response.status }
    );
  }

  return NextResponse.json(payload, { status: 200 });
}
