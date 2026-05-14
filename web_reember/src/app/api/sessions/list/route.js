import { cookies } from "next/headers";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("access_token")?.value;
    const sessionid = cookieStore.get("sessionid")?.value;

    console.log("[sessions/list] Fetching sessions");
    console.log("[sessions/list] Token present:", !!token);
    console.log("[sessions/list] Session ID present:", !!sessionid);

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
      console.log("[sessions/list] Sending cookies:", cookieHeader.map(c => c.split("=")[0]).join(", "));
    }

    const url = `${API_BASE}/api/inventory-sessions/`;
    console.log("[sessions/list] Calling backend:", url);

    const response = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      credentials: "include",
    });

    console.log("[sessions/list] Backend response status:", response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `[sessions/list] Failed to fetch sessions: ${response.status} ${response.statusText}`,
        errorText
      );
      return Response.json(
        { error: "Failed to fetch sessions" },
        { status: response.status }
      );
    }

    const data = await response.json();
    console.log("[sessions/list] Success! Returning:", data);
    return Response.json(data);
  } catch (error) {
    console.error("[sessions/list] Unexpected error:", error);
    return Response.json(
      { error: "Failed to fetch sessions" },
      { status: 500 }
    );
  }
}
