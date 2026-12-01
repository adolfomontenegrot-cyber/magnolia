import crypto from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { baseUrl } from "@/lib/clinic";
import { findProfessionalByEmail, upcomingConfirmed } from "@/lib/db";
import { exchangeGoogleCode, googleOAuthReady, saveProGoogleTokens, syncProCalendarEvent } from "@/lib/google-oauth";
import { todayCL } from "@/lib/time";

export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function redirectError(code: string) {
  const res = NextResponse.redirect(`${baseUrl()}/panel/login?err=${encodeURIComponent(code)}`);
  res.cookies.delete("magnolia_g_state");
  return res;
}

export async function GET(req: NextRequest) {
  if (!googleOAuthReady()) return redirectError("not_configured");

  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return redirectError("cancelled");

  const code = sp.get("code") || "";
  const state = sp.get("state") || "";
  const savedState = req.cookies.get("magnolia_g_state")?.value || "";
  if (!code || !safeEqual(state, savedState)) return redirectError("oauth_failed");

  let email = "";
  let refreshToken = "";
  try {
    const tokens = await exchangeGoogleCode(code);
    email = tokens.email;
    refreshToken = tokens.refreshToken;
  } catch (e) {
    console.error("Google OAuth callback error:", (e as Error).message);
    return redirectError("oauth_failed");
  }

  const pro = await findProfessionalByEmail(email);
  if (!pro) return redirectError("no_account");

  await saveProGoogleTokens(pro.id, email, refreshToken);
  await startSession(`pro:${pro.id}`);

  // Sincroniza en segundo plano las citas confirmadas futuras que aún no estén en el Google Calendar del profesional
  after(async () => {
    try {
      const pending = (await upcomingConfirmed(todayCL())).filter(
        b => b.kind === "paciente" && b.professionalId === pro.id && !b.proGcalEventId,
      );
      for (const b of pending) await syncProCalendarEvent(b);
    } catch (e) {
      console.error("Backfill Google Calendar personal:", pro.id, (e as Error).message);
    }
  });

  const res = NextResponse.redirect(`${baseUrl()}/panel`);
  res.cookies.delete("magnolia_g_state");
  return res;
}
