import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { syncPayment } from "@/lib/payments";

// Aviso automático de Mercado Pago cuando cambia el estado de un pago.
// El estado real siempre se consulta a la API de Mercado Pago; el aviso solo indica qué pago revisar.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  const type = String(body.type || body.topic || url.searchParams.get("type") || url.searchParams.get("topic") || "");
  const id = String((body.data as { id?: string })?.id || url.searchParams.get("data.id") || url.searchParams.get("id") || "");
  if (type !== "payment" || !id) return NextResponse.json({ ok: true });

  // Verificación de firma (opcional, se activa con MP_WEBHOOK_SECRET).
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (secret) {
    const sig = req.headers.get("x-signature") || "";
    const reqId = req.headers.get("x-request-id") || "";
    const parts = Object.fromEntries(sig.split(",").map(p => p.trim().split("=") as [string, string]));
    const manifest = `id:${id.toLowerCase()};request-id:${reqId};ts:${parts.ts};`;
    const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
    if (!parts.v1 || parts.v1 !== expected) return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }

  try { await syncPayment(id); }
  catch (e) { console.error("Webhook MP", e); return NextResponse.json({ error: "reintentar" }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
