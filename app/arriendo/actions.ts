"use server";
import crypto from "node:crypto";
import { getSettings, insertBooking, transaction, updateBooking, type Booking } from "@/lib/db";
import { checkoutUrl, paymentsLive, type PaymentGateway } from "@/lib/payments";
import { RENTAL_NAME, RENTAL_TREATMENT_ID, rentalAvailable, rentalEnabled } from "@/lib/rental";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { syncCalendars } from "@/lib/sync";
import { isValidDate, toHHMM, toMin } from "@/lib/time";

export type RentalInput = { date: string; start: string; hours: number; name: string; phone: string; email: string; note: string; gateway?: PaymentGateway };

export async function createRental(input: RentalInput): Promise<{ url?: string; error?: string }> {
  const s = await getSettings();
  if (!(await rentalEnabled(s))) return { error: "El arriendo online no está disponible por ahora. Escríbenos para coordinar." };
  const name = String(input.name || "").trim().slice(0, 80);
  const phone = String(input.phone || "").trim().slice(0, 30);
  const email = String(input.email || "").trim().slice(0, 120);
  const note = String(input.note || "").trim().slice(0, 300);
  const hours = Math.floor(Number(input.hours));
  if (name.length < 3) return { error: "Escribe tu nombre y apellido." };
  if (phone.replace(/\D/g, "").length < 8) return { error: "Revisa tu teléfono: debe tener al menos 8 dígitos." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Revisa tu correo: ahí te llega la confirmación." };
  if (!isValidDate(String(input.date)) || !/^\d{2}:\d{2}$/.test(String(input.start)) || !(hours >= s.rentalMinHours)) return { error: "Elige día, hora y cuántas horas." };

  if (tooMany(`reserva:${await clientIp()}`, 6, 30 * 60_000))
    return { error: "Hiciste muchas reservas seguidas sin pagar. Espera un rato o escríbenos para agendar." };
  await syncCalendars();
  const now = Date.now();
  let booking: Booking;
  try {
    booking = await transaction(async () => {
      if (!(await rentalAvailable(input.date, input.start, hours, s))) throw new Error("taken");
      const price = hours * s.rentalPrice;
      const b: Booking = {
        id: crypto.randomUUID(), kind: "arriendo", gcalEventId: "", treatmentId: RENTAL_TREATMENT_ID, treatmentName: RENTAL_NAME,
        price, deposit: price, duration: hours * 60, date: input.date, start: input.start, end: toHHMM(toMin(input.start) + hours * 60),
        name, phone, email, note, status: "pendiente_pago", paymentId: "", paymentStatus: "", source: "arriendo",
        createdAt: new Date(now).toISOString(), expiresAt: new Date(now + s.holdMinutes * 60_000).toISOString(),
        professionalId: "", professionalName: "", room: "sala",
      };
      await insertBooking(b);
      return b;
    });
  } catch (e) {
    if ((e as Error).message === "taken") return { error: "Ese horario se acaba de ocupar. Elige otro, por favor." };
    throw e;
  }
  try {
    return { url: await checkoutUrl(booking, input.gateway) };
  } catch (e) {
    console.error("Error creando el pago del arriendo", e);
    await updateBooking(booking.id, { status: "expirada" });
    return { error: paymentsLive() ? "No pudimos conectar con el medio de pago. Intenta de nuevo en unos minutos." : "El pago online aún no está activo. Escríbenos para coordinar." };
  }
}
