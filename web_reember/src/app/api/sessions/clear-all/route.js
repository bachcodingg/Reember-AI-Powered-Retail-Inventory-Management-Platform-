import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const COOKIE_NAME = "auth_token";
const getDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

export async function DELETE(request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const targetUrl = `${getDjangoUrl()}/api/sessions/clear-all/`;
  console.log("[clear-all] Calling Django:", targetUrl);

  try {
    const response = await fetch(targetUrl, {
      method: "DELETE",
      headers,
      credentials: "include",
    });
    console.log("[clear-all] Django status:", response.status);
    const payload = await response.json().catch(() => ({}));
    console.log("[clear-all] Django payload:", payload);

    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to clear sessions." },
        { status: response.status }
      );
    }
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    console.error("[clear-all] Fetch error:", err);
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}