import { NextResponse } from "next/server";

const COOKIE_NAME = "auth_token";
const isProd = process.env.NODE_ENV === "production";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    // secure: process.env.NODE_ENV === "production",
    // sameSite: "lax",
    sameSite: isProd ? "none" : "lax",
    secure: false,
    path: "/",
    maxAge: 0
  });
  return response;
}
