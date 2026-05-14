/**
 * Simple in-memory rate limiter.
 * Tracks requests per IP and blocks if limit is exceeded.
 *
 * Usage:
 *   import { checkRateLimit } from "@/lib/rate-limit";
 *   const limitResult = checkRateLimit(request, { maxRequests: 10, windowMs: 60000 });
 *   if (!limitResult.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
 */

const ipRequestMap = new Map();

// Clean up old entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, data] of ipRequestMap) {
    if (now - data.windowStart > data.windowMs * 2) {
      ipRequestMap.delete(ip);
    }
  }
}, 5 * 60 * 1000);

export function checkRateLimit(request, { maxRequests = 10, windowMs = 60000 } = {}) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const now = Date.now();
  const entry = ipRequestMap.get(ip);

  if (!entry || now - entry.windowStart > windowMs) {
    // New window
    ipRequestMap.set(ip, { windowStart: now, count: 1, windowMs });
    return { allowed: true, remaining: maxRequests - 1, ip };
  }

  entry.count += 1;

  if (entry.count > maxRequests) {
    return { allowed: false, remaining: 0, ip };
  }

  return { allowed: true, remaining: maxRequests - entry.count, ip };
}
