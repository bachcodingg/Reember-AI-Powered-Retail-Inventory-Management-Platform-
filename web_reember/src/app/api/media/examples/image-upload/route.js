import { NextResponse } from "next/server";
import { getAuthToken } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getMediaImageFetchUrl,
  getMediaImageUploadUrl
} from "../../../../../lib/backend";
import {
  getUploadedFileFromForm,
  requestBackendJson
} from "../../../../../lib/media-server";

export const runtime = "nodejs";

// Max image file size: 20MB
const MAX_FILE_SIZE = 20 * 1024 * 1024;

export async function POST(request) {
  // 1. Auth guard
  const token = await getAuthToken();
  if (!token) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  // 2. Rate limit: max 20 image uploads per minute per IP
  const limit = checkRateLimit(request, { maxRequests: 20, windowMs: 60000 });
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }

  // 3. Parse form data
  let formData;
  try {
    formData = await request.formData();
  } catch (_error) {
    return NextResponse.json({ error: "Expected multipart/form-data body." }, { status: 400 });
  }

  const file = getUploadedFileFromForm(formData);
  const path = String(formData.get("path") || "").trim();
  const requestedContentType = String(formData.get("content_type") || "").trim();

  if (!file) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  if (!path) {
    return NextResponse.json({ error: "path is required" }, { status: 400 });
  }

  // 4. File size limit
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.` },
      { status: 413 }
    );
  }

  // 5. Get upload URL from backend
  const contentType = requestedContentType || file.type || "image/jpeg";
  const init = await requestBackendJson(getMediaImageUploadUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, content_type: contentType })
  });
  if (!init.ok) {
    return NextResponse.json(init.payload, { status: init.status });
  }

  const uploadUrl = String(init.payload?.upload_url || "").trim();
  const key = String(init.payload?.key || path).trim();
  if (!uploadUrl) {
    return NextResponse.json({ error: "Backend did not return upload_url." }, { status: 502 });
  }

  // 6. Upload bytes to signed URL
  let putResponse;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    putResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: bytes
    });
  } catch (_error) {
    return NextResponse.json({ error: "Failed while uploading bytes to signed URL." }, { status: 502 });
  }

  if (!putResponse.ok) {
    const detail = await putResponse.text().catch(() => "");
    return NextResponse.json({ error: "Signed URL upload failed.", detail: detail || null }, { status: 502 });
  }

  // 7. Get fetch URL
  const fetchResult = await requestBackendJson(
    `${getMediaImageFetchUrl()}?path=${encodeURIComponent(key)}`,
    { method: "GET" }
  );

  return NextResponse.json({
    ok: true,
    key,
    bucket: init.payload?.bucket || null,
    etag: putResponse.headers.get("etag") || null,
    fetch_url: fetchResult.payload?.fetch_url || null,
    upload: init.payload
  }, { status: 200 });
}
