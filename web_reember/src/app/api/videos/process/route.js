import { NextResponse } from "next/server";
import { getAuthToken } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";

const getLocalDjangoUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const getProcessVideoUrl = () => `${getLocalDjangoUrl()}/api/process-video/`;

// Max request body size: 1MB (only sends video_id, not the actual video)
const MAX_BODY_SIZE = 1 * 1024 * 1024;

export async function POST(request) {
  // 1. Auth guard
  const token = await getAuthToken();
  if (!token) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  // 2. Rate limit: max 10 process requests per minute per IP
  const limit = checkRateLimit(request, { maxRequests: 10, windowMs: 60000 });
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }

  // 3. Parse and validate body size
  let body;
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_SIZE) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 });
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const { video_id, session_id } = body;
  if (!video_id) {
    return NextResponse.json({ error: "video_id is required." }, { status: 400 });
  }

  // 4. Forward to Django with auth (hybrid processing always enabled)
  let response;
  try {
    response = await fetch(getProcessVideoUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        video_id,
        session_id
      }),
    });
  } catch {
    return NextResponse.json({ error: "Could not reach processing service." }, { status: 502 });
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return NextResponse.json({ error: payload?.error || "Processing failed." }, { status: response.status });
  }

  return NextResponse.json(payload, { status: 200 });
}
