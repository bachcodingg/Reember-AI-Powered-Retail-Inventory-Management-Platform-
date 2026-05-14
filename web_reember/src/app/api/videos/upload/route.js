import { NextResponse } from "next/server";
import { getAuthToken } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { getVideosUrl } from "@/lib/backend";

// Max video file size: 500MB
const MAX_FILE_SIZE = 500 * 1024 * 1024;

export async function POST(request) {
  // 1. Auth guard
  const token = await getAuthToken();
  if (!token) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  // 2. Rate limit: max 5 uploads per minute per IP
  const limit = checkRateLimit(request, { maxRequests: 5, windowMs: 60000 });
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }

  // 3. Parse form data
  let formData;
  try {
    formData = await request.formData();
  } catch (_e) {
    return NextResponse.json({ error: "Invalid form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const title = formData.get("title") || "Untitled";

  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Video file is required." }, { status: 400 });
  }

  // 4. File size limit
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.` },
      { status: 413 }
    );
  }

  // 5. Forward to Django
  const backendForm = new FormData();
  backendForm.append("file", file, file.name || "upload.webm");
  backendForm.append("title", title);

  let response;
  try {
    response = await fetch(`${getVideosUrl()}/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: backendForm,
    });
  } catch (_e) {
    return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return NextResponse.json({ error: payload?.error || "Upload failed." }, { status: response.status });
  }

  return NextResponse.json(payload, { status: 200 });
}
