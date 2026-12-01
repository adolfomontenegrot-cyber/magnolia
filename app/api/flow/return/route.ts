import { NextResponse } from "next/server";
import { getBooking } from "@/lib/db";
import { baseUrl, resultPath, syncFlowPayment } from "@/lib/payments";

export const dynamic = "force-dynamic";

async function handle(req: Request) {
  const url = new URL(req.url);
  let token = url.searchParams.get("token")?.trim() || "";
  if (!token && req.method === "POST") {
    try {
      const text = await req.text();
      token = new URLSearchParams(text).get("token")?.trim() || "";
    } catch { /* ignorar */ }
  }
  let booking = null;
  if (token) {
    try { booking = await syncFlowPayment(token); }
    catch (e) { console.error("Flow return:", (e as Error).message); }
  }
  if (!booking) {
    const id = url.searchParams.get("b") || "";
    if (id) booking = await getBooking(id);
  }
  const dest = booking ? `${baseUrl()}${resultPath(booking)}` : `${baseUrl()}/reservar/resultado`;
  return NextResponse.redirect(dest, 303);
}

/** Flow devuelve al paciente por POST con token; aceptamos GET por si recarga la URL. */
export const POST = handle;
export const GET = handle;
