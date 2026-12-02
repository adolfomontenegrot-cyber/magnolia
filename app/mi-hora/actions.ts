"use server";
import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { getCoupon, getSettings, getTreatment, incrementCouponUses, insertBooking, transaction, updateBooking, type Booking } from "@/lib/db";
import { onBookingConfirmed } from "@/lib/notify";
import { checkoutUrl, onlineAmount, paymentsLive, type PaymentGateway } from "@/lib/payments";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { findPatientByRut, fullName, patientByQuickToken, quickOptions, quickToken, setBookingPatient } from "@/lib/records";
import { rutValid } from "@/lib/rut";
import { ANY, pickProfessional } from "@/lib/slots";
import { syncCalendars } from "@/lib/sync";
import { isValidDate, toHHMM, toMin } from "@/lib/time";

/** Entrar con el RUT: si tiene un tratamiento en curso, lleva a su página personal. Con freno para que no se prueben RUT al azar. */
export async function lookupAction(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const ip = await clientIp();
  if (tooMany(`mi-hora:${ip}`, 5, 15 * 60_000, false) || tooMany(`mi-hora-dia:${ip}`, 20, 24 * 60 * 60_000, false))
    return { error: "Demasiados intentos. Espera un rato o escríbenos." };
  const rut = String(fd.get("rut") || "").trim();
  if (!rutValid(rut)) return { error: "Revisa tu RUT." };
  tooMany(`mi-hora-dia:${ip}`, 20, 24 * 60 * 60_000);
  const p = await findPatientByRut(rut);
  if (!p || !(await quickOptions(p.id)).length) {
    tooMany(`mi-hora:${ip}`, 5, 15 * 60_000);
    return { error: "No encontramos un tratamiento en curso con ese RUT. Revísalo o reserva como paciente nuevo." };
  }
  redirect(`/mi-hora/${await quickToken(p.id)}`);
}

/** Reserva la próxima sesión. Con plan activo o cupón 100% queda confirmada sin abono; si no, pasa a pagar con la pasarela elegida. */
export async function quickBookAction(
  token: string,
  optionKey: string,
  date: string,
  start: string,
  gateway?: PaymentGateway,
  couponCode?: string,
): Promise<{ error?: string; url?: string; ok?: string }> {
  const p = await patientByQuickToken(token);
  if (!p) return { error: "Este link ya no es válido. Pide uno nuevo a la clínica." };
  const opt = (await quickOptions(p.id)).find(o => o.key === optionKey);
  const t = opt ? await getTreatment(opt.treatmentId) : null;
  if (!opt || !t || !t.active) return { error: "Ese tratamiento ya no se puede agendar en línea. Escríbenos." };
  if (!isValidDate(date) || !/^\d{2}:\d{2}$/.test(start)) return { error: "Elige un día y una hora." };
  if (tooMany(`mi-hora-reserva:${p.id}`, 6, 60 * 60_000)) return { error: "Hiciste varias reservas seguidas. Escríbenos para agendar." };

  let coupon: { code: string; percent: number } | null = null;
  if (!opt.withPlan && couponCode && String(couponCode).trim()) {
    const c = await getCoupon(String(couponCode));
    if (!c || !c.active) return { error: "Ese código no existe o no está activo." };
    if (c.maxUses > 0 && c.uses >= c.maxUses) return { error: "Ese código ya alcanzó su límite de usos." };
    coupon = { code: c.code, percent: c.percent };
  }

  await syncCalendars();
  const settings = await getSettings();
  const baseDeposit = opt.withPlan ? 0 : onlineAmount(t, settings.deposit);
  const factor = coupon ? (100 - coupon.percent) / 100 : 1;
  const finalDeposit = Math.max(0, Math.round(baseDeposit * factor));
  const finalPrice = Math.max(0, Math.round(t.price * factor));
  const isFree = opt.withPlan || finalDeposit === 0;
  const baseNote = opt.withPlan ? `Agendamiento rápido · ${opt.treatmentName} (${opt.detail.toLowerCase()})` : "Agendamiento rápido";
  const note = coupon ? `${baseNote} · [Cupón ${coupon.code} −${coupon.percent}%]` : baseNote;

  const now = Date.now();
  let booking: Booking;
  try {
    booking = await transaction(async () => {
      const pro = await pickProfessional(date, start, t, opt.professionalId || ANY, settings);
      if (!pro) throw new Error("taken");
      const b: Booking = {
        id: crypto.randomUUID(), kind: "paciente", gcalEventId: "", treatmentId: t.id, treatmentName: t.name, price: finalPrice,
        deposit: finalDeposit, duration: t.duration,
        date, start, end: toHHMM(toMin(start) + t.duration), name: fullName(p), phone: p.phone, email: p.email,
        note,
        status: isFree ? "confirmada" : "pendiente_pago",
        paymentId: isFree && coupon ? `cupon:${coupon.code}` : "",
        paymentStatus: isFree ? "approved" : "",
        source: "rapida",
        createdAt: new Date(now).toISOString(),
        expiresAt: isFree ? "" : new Date(now + settings.holdMinutes * 60_000).toISOString(),
        professionalId: pro.id, professionalName: pro.name,
        room: t.room,
      };
      await insertBooking(b);
      if (coupon) await incrementCouponUses(coupon.code);
      return b;
    });
  } catch (e) {
    if ((e as Error).message === "taken") return { error: "Esa hora se acaba de ocupar. Elige otra, por favor." };
    throw e;
  }
  await setBookingPatient(booking.id, p.id);
  if (isFree) {
    await onBookingConfirmed(booking);
    return { ok: booking.id };
  }
  try {
    return { url: await checkoutUrl(booking, gateway) };
  } catch (e) {
    console.error("Pago agendamiento rápido", e);
    await updateBooking(booking.id, { status: "expirada" });
    return { error: paymentsLive() ? "No pudimos conectar con el medio de pago. Intenta de nuevo en unos minutos." : "El pago online aún no está activo. Escríbenos para agendar." };
  }
}
