import { NextResponse } from "next/server";

export const runtime = "nodejs";

// POST /api/videos/put
// Body: FormData { upload_url: string, file: Blob }
// Proxies the video PUT to S3 server-side to avoid CORS.
// AppRunner always signs presigned URLs with Content-Type: video/mp4,
// so we must send exactly that header regardless of actual file type.
export async function POST(request) {
  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data body." }, { status: 400 });
  }

  const uploadUrl = formData.get("upload_url");
  const file = formData.get("file");

  if (!uploadUrl || typeof uploadUrl !== "string") {
    return NextResponse.json({ error: "upload_url is required." }, { status: 400 });
  }
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "file is required." }, { status: 400 });
  }

  // AppRunner hardcodes content-type=video/mp4 in all presigned URL signatures.
  // We must send exactly this value or S3 returns 403 SignatureDoesNotMatch.
  const signedContentType = "video/mp4";

  const buffer = Buffer.from(await file.arrayBuffer());

  let response;
  try {
    response = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": signedContentType },
      body: buffer,
    });
  } catch {
    return NextResponse.json({ error: "Could not reach S3." }, { status: 502 });
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("[videos/put] S3 error:", response.status, detail);
    return NextResponse.json(
      { error: `S3 upload failed: ${response.status}`, detail: detail || null },
      { status: response.status }
    );
  }

  console.log("[videos/put] S3 PUT success");
  return NextResponse.json({ ok: true });
}