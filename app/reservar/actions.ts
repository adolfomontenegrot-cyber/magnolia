"use server";
import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { CONSENT_COOKIE } from "@/lib/consent";
import { getBooking, getCoupon, getSettings, getTreatment, incrementCouponUses, insertBooking, saveTracking, transaction, updateBooking, type Booking, type Tracking } from "@/lib/db";
import { eventIds, sendMetaEvent } from "@/lib/meta";
import { onBookingConfirmed } from "@/lib/notify";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { syncCalendars } from "@/lib/sync";
import { applyPaymentResult, baseUrl, checkoutUrl, onlineAmount, paymentsLive, resultPath, simulationAllowed, type PaymentGateway } from "@/lib/payments";
import { ANY, pickProfessional } from "@/lib/slots";
import { isValidDate, toHHMM, toMin } from "@/lib/time";
import { findPatientByRut, fullName, setBookingPatient, setBookingRut, updatePatient } from "@/lib/records";
import { formatRut, rutValid } from "@/lib/rut";

export type BookingInput = { treatmentId: string; professionalId: string; date: string; start: string; name: string; phone: string; email: string; note: string; site?: string; rut?: string; gateway?: PaymentGateway; couponCode?: string };

export async function validateCouponAction(rawCode: string): Promise<{ ok: boolean; code?: string; percent?: number; error?: string }> {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return { ok: false, error: "Escribe un código." };
  const c = await getCoupon(code);
  if (!c || !c.active) return { ok: false, error: "Ese código no existe o no está activo." };
  if (c.maxUses > 0 && c.uses >= c.maxUses) return { ok: false, error: "Ese código ya alcanzó su límite de usos." };
  return { ok: true, code: c.code, percent: c.percent };
}

/** Cookies del Pixel de Meta y datos del navegador, para atribuir la reserva al anuncio que la trajo. */
async function readTracking(): Promise<Tracking> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  if (c.get(CONSENT_COOKIE)?.value !== "all") return { consent: false }; // sin permiso no se guarda nada para Meta
  return {
    consent: true,
    fbp: c.get("_fbp")?.value, fbc: c.get("_fbc")?.value,
    ip: (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || undefined,
    ua: h.get("user-agent") || undefined,
    url: h.get("referer") || undefined,
  };
}

export async function createBooking(input: BookingInput): Promise<{ url?: string; id?: string; error?: string }> {
  const t = await getTreatment(String(input.treatmentId));
  if (!t || !t.active) return { error: "Ese tratamiento ya no está disponible." };
  const rut = String(input.rut || "").trim();
  const known = rut && rutValid(rut) ? await findPatientByRut(rut) : null;
  const name = (String(input.name || "").trim() || (known ? fullName(known) : "")).slice(0, 80);
  const phone = (String(input.phone || "").trim() || known?.phone || "").slice(0, 30);
  const email = (String(input.email || "").trim() || known?.email || "").slice(0, 120);
  const baseNote = String(input.note || "").trim().slice(0, 260);
  if (name.length < 3) return { error: "Escribe tu nombre y apellido." };
  if (phone.replace(/\D/g, "").length < 8) return { error: "Revisa tu teléfono: debe tener al menos 8 dígitos." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Revisa tu correo: ahí te llega la confirmación." };
  if (!isValidDate(String(input.date)) || !/^\d{2}:\d{2}$/.test(String(input.start))) return { error: "Elige un día y una hora." };

  let coupon: { code: string; percent: number } | null = null;
  if (input.couponCode && String(input.couponCode).trim()) {
    const chk = await validateCouponAction(String(input.couponCode));
    if (!chk.ok || !chk.code || !chk.percent) return { error: chk.error || "Código de descuento inválido." };
    coupon = { code: chk.code, percent: chk.percent };
  }

  if (tooMany(`reserva:${await clientIp()}`, 6, 30 * 60_000))
    return { error: "Hiciste muchas reservas seguidas sin pagar. Espera un rato o escríbenos para agendar." };
  await syncCalendars();
  const settings = await getSettings();
  const baseDeposit = onlineAmount(t, settings.deposit);
  const factor = coupon ? (100 - coupon.percent) / 100 : 1;
  const finalDeposit = Math.max(0, Math.round(baseDeposit * factor));
  const finalPrice = Math.max(0, Math.round(t.price * factor));
  const note = coupon ? `${baseNote ? `${baseNote} · ` : ""}[Cupón ${coupon.code} −${coupon.percent}%]`.slice(0, 300) : baseNote;
  const isFree = finalDeposit === 0;

  const now = Date.now();
  let booking: Booking;
  try {
    booking = await transaction(async () => {
      const pro = await pickProfessional(input.date, input.start, t, String(input.professionalId || ANY), settings);
      if (!pro) throw new Error("taken");
      const b: Booking = {
        id: crypto.randomUUID(), kind: "paciente", gcalEventId: "", treatmentId: t.id, treatmentName: t.name, price: finalPrice,
        deposit: finalDeposit, duration: t.duration,
        date: input.date, start: input.start, end: toHHMM(toMin(input.start) + t.duration),
        name, phone, email, note,
        status: isFree ? "confirmada" : "pendiente_pago",
        paymentId: isFree && coupon ? `cupon:${coupon.code}` : "",
        paymentStatus: isFree ? "approved" : "",
        source: input.site === "maka" ? "web-maka" : "web",
        createdAt: new Date(now).toISOString(),
        expiresAt: isFree ? "" : new Date(now + settings.holdMinutes * 60_000).toISOString(),
        professionalId: pro.id, professionalName: pro.name,
      };
      await insertBooking(b);
      if (known) {
        await setBookingPatient(b.id, known.id);
        if ((!known.email && email) || (!known.phone && phone)) await updatePatient(known.id, { ...known, email: known.email || email, phone: known.phone || phone });
      }
      else if (rut && rutValid(rut)) await setBookingRut(b.id, formatRut(rut));
      if (coupon) await incrementCouponUses(coupon.code);
      return b;
    });
  } catch (e) {
    if ((e as Error).message === "taken") return { error: "Esa hora se acaba de ocupar. Elige otra, por favor." };
    throw e;
  }

  if (isFree) {
    await onBookingConfirmed(booking);
    return { url: `${baseUrl()}${resultPath(booking)}`, id: booking.id };
  }

  try {
    const url = await checkoutUrl(booking, input.gateway);
    const tracking = await readTracking();
    await saveTracking(booking.id, tracking);
    after(() => sendMetaEvent("InitiateCheckout", booking, tracking, eventIds.initiateCheckout(booking.id))
      .catch(e => console.error("Meta (InitiateCheckout)", booking.id, (e as Error).message)));
    return { url, id: booking.id };
  } catch (e) {
    console.error("Error creando el pago", e);
    await updateBooking(booking.id, { status: "expirada" });
    if (!paymentsLive()) return { error: "Las reservas con pago online se activan muy pronto. Mientras tanto, escríbenos por WhatsApp para agendar." };
    return { error: "No pudimos conectar con la pasarela de pago. Intenta de nuevo en unos minutos." };
  }
}

/** Pago simulado: solo funciona cuando no hay pasarela configurada. */
export async function simulatePayment(id: string, approve: boolean) {
  if (paymentsLive() || !simulationAllowed()) throw new Error("El pago simulado está desactivado.");
  const b = await getBooking(id);
  if (!b) redirect("/");
  await applyPaymentResult(b, `sim-${Date.now()}`, approve ? "approved" : "rejected", b.deposit);
  const updated = await getBooking(id);
  if (updated?.status === "confirmada") await onBookingConfirmed(updated);
  redirect(resultPath(b));
}

/** Vuelve a intentar el pago de una reserva que todavía tiene la hora guardada. */
export async function retryPayment(id: string) {
  const b = await getBooking(id);
  if (!b) redirect("/");
  if (b.status !== "pendiente_pago" || b.expiresAt < new Date().toISOString()) redirect(resultPath(b));
  redirect(await checkoutUrl(b));
}

export async function recognizeRutAction(rut: string): Promise<{ found: boolean; firstName?: string; phone?: string; email?: string }> {
  if (!rutValid(rut) || tooMany(`rut:${await clientIp()}`, 15, 15 * 60_000)) return { found: false };
  const p = await findPatientByRut(rut);
  if (!p) return { found: false };
  const maskPhone = (x: string) => { const d = x.replace(/\D/g, ""); return d.length >= 8 ? `•••• ${d.slice(-4)}` : ""; };
  const maskEmail = (x: string) => { const [u, dom] = x.split("@"); return dom ? `${u.slice(0, 1)}•••@${dom}` : ""; };
  return { found: true, firstName: p.firstName.split(" ")[0], phone: maskPhone(p.phone), email: maskEmail(p.email) };
}
