import { NextResponse } from "next/server";
import { getMediaVideoMultipartPartUrl } from "@/lib/backend";

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch (_e) { body = {}; }

  const { upload_id, key, part_number } = body;
  if (!upload_id || !key || !part_number) {
    return NextResponse.json({ error: "upload_id, key, and part_number are required." }, { status: 400 });
  }

  let response;
  try {
    response = await fetch(getMediaVideoMultipartPartUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upload_id, key, part_number }),
    });
  } catch (_e) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[part-url] Django response:", payload);
  if (!response.ok) {
    return NextResponse.json({ error: payload?.error || "Failed to get part URL." }, { status: response.status });
  }

  return NextResponse.json(payload); // { presigned_url }
}