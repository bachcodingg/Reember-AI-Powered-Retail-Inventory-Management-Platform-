import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function GET(request, { params }) {
  try {
    // In Next.js 15+, params might be a Promise. Await if needed.
    const resolvedParams = await Promise.resolve(params);
    const sessionId = resolvedParams?.sessionId;

    console.log("[sessions/items] Params:", resolvedParams);
    console.log("[sessions/items] SessionId:", sessionId);

    if (!sessionId) {
      return NextResponse.json(
        { error: "SessionId is required" },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    const sessionid = cookieStore.get("sessionid")?.value;

    console.log(`[sessions/${sessionId}/items] Fetching session items`);

    const headers = {
      "Content-Type": "application/json",
    };

    // Add session cookie if present
    let cookieHeader = [];
    if (sessionid) {
      cookieHeader.push(`sessionid=${sessionid}`);
    }
    if (token) {
      cookieHeader.push(`access_token=${token}`);
    }
    if (cookieHeader.length > 0) {
      headers.Cookie = cookieHeader.join("; ");
    }

    const url = `${API_BASE}/api/sessions/${sessionId}/items/`;
    console.log(`[sessions/${sessionId}/items] Calling backend:`, url);

    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      credentials: "include",
    });

    console.log(`[sessions/${sessionId}/items] Backend response status:`, response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `[sessions/${sessionId}/items] Failed to fetch:`,
        response.status,
        errorText
      );
      return NextResponse.json(
        { error: "Failed to fetch session items" },
        { status: response.status }
      );
    }

    const data = await response.json();
    console.log(`[sessions/${sessionId}/items] Success!`);
    return NextResponse.json(data);
  } catch (error) {
    console.error("[sessions/[sessionId]/items] Unexpected error:", error);
    return NextResponse.json(
      { error: "Failed to fetch session items" },
      { status: 500 }
    );
  }
}
