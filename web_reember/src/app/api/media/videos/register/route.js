import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getVideoUploadUrl, getAuthMeUrl } from "@/lib/backend";

const COOKIE_NAME = "auth_token";

// Returns { token, userId } — not just userId
async function getUserAuth() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return { token: null, userId: null };

    try {
        const res = await fetch(getAuthMeUrl(), {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
        });

        const data = await res.json().catch(() => null); 
        console.log("[register] /me status:", res.status, "data:", JSON.stringify(data));

        if (!res.ok) return { token, userId: null };

        const userId = data?.user?.sub || data?.user?.user_id || data?.user?.id || null;
        return { token, userId };
    } catch (_e) {
        return { token, userId: null };
    }
}

export async function POST(request) {
    let body = {};
    try { body = await request.json(); } catch (_e) { body = {}; }

    const { s3_key, filename, content_type } = body;
    if (!s3_key) {
        return NextResponse.json({ error: "s3_key is required." }, { status: 400 });
    }

    const { token, userId } = await getUserAuth();
    console.log("[register] token present:", !!token, "userId:", userId);

    if (!token) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
    if (!userId) return NextResponse.json({ error: "Could not resolve user." }, { status: 401 });

    console.log("[register] user_id:", userId, "s3_key:", s3_key);

    let response;
    try {
        response = await fetch(getVideoUploadUrl(), {
            method: "POST",
            // Bug 2 fixed: Authorization was outside the headers object
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`,
            },
            // Bug 3 fixed: was using undefined variable user_id, now using userId
            body: JSON.stringify({ s3_key, filename, content_type, user_id: userId }),
        });
    } catch (_e) {
        return NextResponse.json({ error: "Could not reach backend." }, { status: 502 });
    }

    const payload = await response.json().catch(() => ({}));
    console.log("[register] Django response:", response.status, JSON.stringify(payload));

    if (!response.ok) {
        return NextResponse.json(
            { error: payload?.error || "Failed to register video." },
            { status: response.status }
        );
    }

    return NextResponse.json(payload);
}