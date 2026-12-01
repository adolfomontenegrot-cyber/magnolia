import { NextResponse } from "next/server";
import { isStaff } from "@/lib/auth";
import { getBooking, getProfessional, savePushSubscription } from "@/lib/db";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const sub = body?.subscription;
  const endpoint = String(sub?.endpoint || "");
  const p256dh = String(sub?.keys?.p256dh || ""), auth = String(sub?.keys?.auth || "");
  if (!endpoint.startsWith("https://") || !p256dh || !auth || endpoint.length > 1000) {
    return NextResponse.json({ error: "Suscripción inválida." }, { status: 400 });
  }
  const bookingId = body?.bookingId ? String(body.bookingId) : undefined;
  if (bookingId && !(await getBooking(bookingId))) return NextResponse.json({ error: "Reserva no encontrada." }, { status: 404 });
  const professionalId = body?.professionalId ? String(body.professionalId) : undefined;
  if (professionalId && (!(await isStaff()) || !(await getProfessional(professionalId)))) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  await savePushSubscription({ endpoint, p256dh, auth, promos: !!body?.promos }, bookingId, professionalId);
  return NextResponse.json({ ok: true });
}
