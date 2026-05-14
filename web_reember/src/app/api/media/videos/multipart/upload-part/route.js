import { NextResponse } from "next/server";

// Proxies binary chunk to S3 server-side to avoid browser CORS restrictions.
// Body: FormData { presigned_url: string, chunk: Blob }
export async function POST(request) {
    let formData;
    try {
        formData = await request.formData();
    } catch (_e) {
        return NextResponse.json({ error: "Invalid form data." }, { status: 400 });
    }

    const presignedUrl = formData.get("presigned_url");
    const chunk = formData.get("chunk");

    if (!presignedUrl || typeof presignedUrl !== "string") {
        return NextResponse.json({ error: "presigned_url is required." }, { status: 400 });
    }
    if (!chunk || typeof chunk === "string") {
        return NextResponse.json({ error: "chunk is required." }, { status: 400 });
    }

    const buffer = Buffer.from(await chunk.arrayBuffer());

    let response;
    try {
        response = await fetch(presignedUrl, {
            method: "PUT",
            // Do NOT send Content-Type — S3 presigned part URLs don't include
            // a content-type condition, and sending one causes a 403 SignatureDoesNotMatch.
            body: buffer,
        });
    } catch (_e) {
        return NextResponse.json({ error: "Could not reach S3." }, { status: 502 });
    }

    if (!response.ok) {
        // Log S3 error body to help debug future issues
        const s3Error = await response.text().catch(() => "");
        console.error("[upload-part] S3 error:", response.status, s3Error);
        return NextResponse.json(
            { error: `S3 part upload failed: ${response.status}` },
            { status: response.status }
        );
    }

    // S3 returns ETag in response header — required for completeMultipart
    const etag = response.headers.get("ETag") || response.headers.get("etag");
    console.log("[upload-part] success, etag:", etag);
    return NextResponse.json({ etag });
}