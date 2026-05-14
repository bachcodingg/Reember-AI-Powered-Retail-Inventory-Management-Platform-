import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ROLES } from "@/constants/roles";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const COOKIE_NAME = "auth_token";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json(
      {
        role: ROLES.STAFF,
        membership: null,
        source: "none",
      },
      { status: 200 }
    );
  }

  try {
    const res = await fetch(`${API_BASE}/api/memberships/me/`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return NextResponse.json(
        {
          role: ROLES.STAFF,
          membership: null,
          source: "fallback",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        role: data?.role || ROLES.STAFF,
        membership: data?.membership || null,
        source: data?.source || "backend",
      },
      { status: 200 }
    );
  } catch (_error) {
    return NextResponse.json(
      {
        role: ROLES.STAFF,
        membership: null,
        source: "fallback",
      },
      { status: 200 }
    );
  }
}