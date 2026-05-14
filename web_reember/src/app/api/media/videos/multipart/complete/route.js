import { NextResponse } from "next/server";
import { getMediaVideoMultipartCompleteUrl } from "@/lib/backend";

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch (_e) { body = {}; }

  const { upload_id, key, parts } = body;
  if (!upload_id || !key || !parts?.length) {
    return NextResponse.json({ error: "upload_id, key, and parts are required." }, { status: 400 });
  }

  let response;
  try {
    response = await fetch(getMediaVideoMultipartCompleteUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upload_id, key, parts }),
    });
  } catch (_e) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return NextResponse.json({ error: payload?.error || "Failed to complete upload." }, { status: response.status });
  }

  return NextResponse.json(payload); // { location, key }
}