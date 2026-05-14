import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function PATCH(request, { params }) {
  const { flagId } = await params;
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  const res = await fetch(
    `${API_BASE}/api/inventory/flags/${flagId}/resolve/`,
    {
      method: "PATCH",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );

  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
}