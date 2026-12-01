import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/clinic";
import { buildGoogleAuthUrl, googleOAuthReady } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!googleOAuthReady()) {
    return NextResponse.redirect(`${baseUrl()}/panel/login?err=not_configured`);
  }
  const state = crypto.randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(buildGoogleAuthUrl(state));
  res.cookies.set("magnolia_g_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
