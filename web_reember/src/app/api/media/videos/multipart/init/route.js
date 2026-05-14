import { NextResponse } from "next/server";
import { getMediaVideoMultipartInitUrl } from "@/lib/backend";

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch (_e) { body = {}; }

  const { filename, content_type, file_size } = body;
  if (!filename || !content_type) {
    return NextResponse.json({ error: "filename and content_type are required." }, { status: 400 });
  }

  // Django expects "path" not "filename"
  const djangoBody = {
    path: filename,
    content_type: content_type,
    file_size: file_size,
  };

  console.log("[multipart/init] sending to Django:", djangoBody);

  let response;
  try {
    response = await fetch(getMediaVideoMultipartInitUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(djangoBody),
    });
  } catch (_e) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  console.log("[multipart/init] Django response:", response.status, payload);

  if (!response.ok) {
    return NextResponse.json(
      { error: payload?.error || payload?.detail || "Failed to init upload." },
      { status: response.status }
    );
  }

  return NextResponse.json(payload); // { upload_id, key }
}