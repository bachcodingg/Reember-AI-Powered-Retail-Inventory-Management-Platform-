import { NextResponse } from "next/server";
import { getMediaVideoMultipartAbortUrl } from "@/lib/backend";

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch (_e) { body = {}; }

  const { upload_id, key } = body;
  if (!upload_id || !key) {
    return NextResponse.json({ error: "upload_id and key are required." }, { status: 400 });
  }

  await fetch(getMediaVideoMultipartAbortUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ upload_id, key }),
  }).catch(() => {});

  return NextResponse.json({ aborted: true });
}