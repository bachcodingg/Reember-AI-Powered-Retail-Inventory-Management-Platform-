import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const COOKIE_NAME = "auth_token";

// Local Django backend for session creation
const getLocalDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const getCreateSessionUrl = () => `${getLocalDjangoUrl()}/api/sessions/create-session/`;

// POST /api/sessions/create-session
// Body: { location_id?, zone_id?, name? }
// Forwards to Django which creates an InventorySession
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
    response = await fetch(getCreateSessionUrl(), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not reach session service." },
      { status: 502 }
    );
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[sessions/create-session] Django response:", response.status,
    JSON.stringify(payload).slice(0, 200));

  if (!response.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to create session." },
      { status: response.status }
    );
  }

  return NextResponse.json(payload, { status: 201 });
}
