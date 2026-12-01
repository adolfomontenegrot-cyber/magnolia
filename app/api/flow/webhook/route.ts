import { NextResponse } from "next/server";
import { syncFlowPayment } from "@/lib/payments";

export const dynamic = "force-dynamic";

/** Confirmación servidor-a-servidor de Flow.cl (envía token por POST form-urlencoded). */
export async function POST(req: Request) {
  let token = "";
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      token = String(fd.get("token") || "").trim();
    } else {
      const text = await req.text();
      token = new URLSearchParams(text).get("token")?.trim() || "";
    }
  } catch { /* cuerpo vacío */ }
  if (!token) token = new URL(req.url).searchParams.get("token")?.trim() || "";
  if (token) {
    try { await syncFlowPayment(token); }
    catch (e) { console.error("Flow webhook:", (e as Error).message); }
  }
  return NextResponse.json({ ok: true });
}
