import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getJobsUrl, getAuthMeUrl } from "@/lib/backend";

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
    const userId =
      data?.user?.sub || data?.user?.user_id || data?.user?.id || null;
    return { token, userId };
  } catch {
    return { token, userId: null };
  }
}

// GET /api/jobs
// Proxies to AppRunner GET /api/jobs?user_id=...
export async function GET() {
  const { token, userId } = await getUserAuth();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  if (!userId) {
    return NextResponse.json({ error: "Could not resolve user." }, { status: 401 });
  }

  let response;
  try {
    response = await fetch(
      `${getJobsUrl()}?user_id=${encodeURIComponent(userId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not reach backend jobs endpoint." },
      { status: 502 }
    );
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[jobs] AppRunner response:", JSON.stringify(payload).slice(0, 300));

  if (!response.ok) {
    return NextResponse.json(
      { error: payload?.error || "Failed to fetch jobs." },
      { status: response.status }
    );
  }

  return NextResponse.json(payload, { status: 200 });
}