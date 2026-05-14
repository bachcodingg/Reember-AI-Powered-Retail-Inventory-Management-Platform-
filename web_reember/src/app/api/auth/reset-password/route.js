import { NextResponse } from "next/server";
import { getAuthConfirmForgotPasswordUrl } from "@/lib/backend";

export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch (_error) {
    body = {};
  }

  const email = String(body?.email || "").trim().toLowerCase();
  const code = String(body?.code || "").trim();
  const newPassword = String(body?.new_password || "");

  if (!email || !code || !newPassword) {
    return NextResponse.json(
      { error: "Email, verification code, and new password are all required." },
      { status: 400 }
    );
  }

  let backendResponse;
  try {
    backendResponse = await fetch(getAuthConfirmForgotPasswordUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code, new_password: newPassword }),
      cache: "no-store"
    });
  } catch (_error) {
    return NextResponse.json(
      { error: "Could not reach backend reset-password endpoint." },
      { status: 502 }
    );
  }

  const payload = await backendResponse.json().catch(() => ({}));
  if (!backendResponse.ok) {
    return NextResponse.json(
      {
        error: payload?.error || "Password reset failed.",
        code: payload?.code || null
      },
      { status: backendResponse.status }
    );
  }

  return NextResponse.json(payload, { status: 200 });
}
