import { NextResponse } from "next/server";
import { getAuthToken } from "@/lib/auth-guard";

const getDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const getLutHealthUrl = () => `${getDjangoUrl()}/api/lut/health/`;

export async function GET(request) {
  // Auth is optional for health check but recommended
  const token = await getAuthToken();

  let response;
  try {
    const headers = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    response = await fetch(getLutHealthUrl(), {
      method: "GET",
      headers,
      timeout: 5000,
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Could not reach LUT health service." },
      { status: 502 }
    );
  }

  const payload = await response.json().catch(() => ({}));
  return NextResponse.json(payload, { status: response.status });
}
