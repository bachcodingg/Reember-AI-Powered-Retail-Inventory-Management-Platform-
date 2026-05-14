import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthMeUrl } from "@/lib/backend";

const COOKIE_NAME = "auth_token";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let backendRes;
  try {
    backendRes = await fetch(getAuthMeUrl(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { error: "Backend unreachable" },
      { status: 502 }
    );
  }

  const data = await backendRes.json().catch(() => ({}));

  if (!backendRes.ok) {
    return NextResponse.json(
      { error: data?.error || "Unauthorized" },
      { status: backendRes.status }
    );
  }

  return NextResponse.json(data);
}