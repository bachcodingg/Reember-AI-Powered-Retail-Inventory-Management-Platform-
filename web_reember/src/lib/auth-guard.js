/**
 * Shared auth guard for API routes.
 * Returns the token if authenticated, or null if not.
 *
 * Usage:
 *   import { getAuthToken } from "@/lib/auth-guard";
 *   const token = await getAuthToken();
 *   if (!token) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
 */

import { cookies } from "next/headers";

const COOKIE_NAME = "auth_token";

export async function getAuthToken() {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value || null;
}
