import { bookingIcs } from "@/lib/calendar";
import { getBooking } from "@/lib/db";

// Descarga del evento de calendario (.ics) de una reserva confirmada. El id de la reserva es aleatorio y no se puede adivinar.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await getBooking((await params).id);
  if (!b || !["confirmada", "atendida"].includes(b.status)) return new Response("Reserva no encontrada", { status: 404 });
  return new Response(bookingIcs(b), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="reserva-magnolia-derm.ics"',
      "Cache-Control": "no-store",
    },
  });
}
