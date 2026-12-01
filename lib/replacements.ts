import "server-only";
import crypto from "node:crypto";
import { calendarBusyOn, syncBookingEvent } from "./agenda";
import { bookingIcs } from "./calendar";
import { baseUrl, resultPath } from "./clinic";
import {
  answerOffer, getSettings, busyBookings, getBooking, getOffer, subscriptionsForProfessional, getProfessional, getReplacement, insertReplacement, offersFor, openReplacementFor,
  professionalsForTreatment, takeReplacement, updateBooking, updateReplacement, upcomingConfirmed,
  type Booking, type Professional, type Replacement,
} from "./db";
import { emailReady, sendEmail } from "./email";
import { simpleEmail } from "./emails/staff";
import { sendPush, pushReady } from "./push";
import { overlaps, shiftsOf } from "./slots";
import { formatDateLong, nowMinutesCL, todayCL, toMin } from "./time";

const clinicEmail = () => process.env.EMAIL_REPLY_TO || process.env.NEXT_PUBLIC_EMAIL || "";
const when = (b: Booking) => `${formatDateLong(b.date).toLowerCase()}, ${b.start}–${b.end}`;
const patientShort = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };

export async function isAbsent(p: Professional, b: Pick<Booking, "date" | "start" | "end">): Promise<boolean> {
  if (p.closedDates.includes(b.date)) return true;
  return overlaps(toMin(b.start), toMin(b.end), (await calendarBusyOn(b.date)).pros[p.id]);
}

export async function outsideShift(p: Professional, b: Booking): Promise<boolean> {
  if (b.source === "panel" || b.kind !== "paciente") return false;
  return !(await inCalendarShift(p, b));
}

async function inCalendarShift(p: Professional, b: Pick<Booking, "date" | "start" | "end">): Promise<boolean> {
  if (!p.shiftsFromCalendar) return true;
  const cal = await calendarBusyOn(b.date);
  if (!cal.shifts) return true;
  const s = toMin(b.start), e = toMin(b.end);
  return (await shiftsOf(p, b.date, await getSettings(), cal)).some(x => s >= x.s && e <= x.e);
}

export async function canCover(p: Professional, b: Booking): Promise<boolean> {
  if (p.id === b.professionalId || !p.active || (await isAbsent(p, b)) || !(await inCalendarShift(p, b))) return false;
  if (!(await professionalsForTreatment(b.treatmentId)).some(q => q.id === p.id)) return false;
  return !(await busyBookings(b.date, new Date().toISOString()))
    .some(o => o.id !== b.id && o.professionalId === p.id && toMin(b.start) < toMin(o.end) && toMin(b.end) > toMin(o.start));
}

async function notifyClinic(subject: string, paragraphs: string[]) {
  const to = clinicEmail();
  if (!to || !emailReady()) { console.info(`[Aviso al equipo no enviado: falta configurar el correo] ${subject}`); return; }
  const m = simpleEmail({ greeting: "Hola:", paragraphs, buttons: [{ label: "Abrir el panel", href: `${baseUrl()}/panel`, primary: true }] });
  await sendEmail({ to, subject, ...m }).catch(e => console.error("Correo al equipo", (e as Error).message));
}

export async function checkReplacements(): Promise<void> {
  const today = todayCL(), nowMin = nowMinutesCL();
  for (const b of await upcomingConfirmed(today)) {
    if (b.kind !== "paciente" || !b.professionalId) continue;
    if (b.date === today && toMin(b.start) <= nowMin) continue;
    const p = await getProfessional(b.professionalId);
    if (!p || (await openReplacementFor(b.id)) || !((await isAbsent(p, b)) || (await outsideShift(p, b)))) continue;
    await startReplacement(b, p);
  }
}

export async function startReplacement(b: Booking, from: Professional): Promise<Replacement> {
  const candidates = await professionalsForTreatment(b.treatmentId);
  const pros: Professional[] = [];
  for (const q of candidates) if (await canCover(q, b)) pros.push(q);
  const r: Replacement = {
    id: crypto.randomUUID(), bookingId: b.id, fromProfessionalId: from.id, status: pros.length ? "abierta" : "sin_reemplazo",
    takenBy: "", createdAt: new Date().toISOString(), resolvedAt: "",
  };
  const offers = pros.map(q => ({ token: crypto.randomBytes(24).toString("base64url"), replacementId: r.id, professionalId: q.id, answer: "" as const, answeredAt: "" }));
  await insertReplacement(r, offers);

  for (const o of offers) {
    const q = pros.find(x => x.id === o.professionalId)!;
    const link = `${baseUrl()}/reemplazo/${o.token}`;
    const question = `¿Puedes atender a ${patientShort(b.name)} el ${when(b)}?`;
    if (q.email && emailReady()) {
      const m = simpleEmail({
        greeting: `Hola ${q.name.split(" ")[0]}:`,
        paragraphs: [`${from.name} no puede atender esta hora y tú estás disponible.`, `${b.treatmentName} · ${patientShort(b.name)} · ${when(b)}.`, "¿La tomas?"],
        buttons: [{ label: "Ver y responder", href: link, primary: true }],
        footnote: "El primero que diga que sí se queda con la paciente.",
      });
      await sendEmail({ to: q.email, subject: question, ...m, idempotencyKey: `reemplazo-${o.token}` })
        .catch(e => console.error("Correo de reemplazo", q.id, (e as Error).message));
    }
    if (pushReady()) {
      for (const s of await subscriptionsForProfessional(q.id))
        await sendPush(s, { title: `¿Puedes reemplazar a ${from.name.split(" ")[0]}?`, body: `${b.treatmentName} · ${when(b)}`, url: `/reemplazo/${o.token}`, tag: `reemplazo-${r.id}` });
    }
  }

  await notifyClinic(
    pros.length ? `Reemplazo pedido: ${b.treatmentName}, ${when(b)}` : `Sin reemplazo: ${b.treatmentName}, ${when(b)}`,
    pros.length
      ? [`${from.name} no puede atender a ${b.name} (${b.treatmentName}, ${when(b)}).`, `Se le preguntó a: ${pros.map(q => q.name).join(", ")}. Te avisamos cuando alguien la tome.`]
      : [`${from.name} no puede atender a ${b.name} (${b.treatmentName}, ${when(b)}) y no hay otro profesional disponible.`, `Hay que contactar a la paciente para cambiar la hora: ${b.phone}${b.email ? ` · ${b.email}` : ""}.`],
  );
  return r;
}

export async function answerReplacement(token: string, answer: "si" | "no"): Promise<"tomada" | "ya_tomada" | "no_puede" | "anotado" | "invalido"> {
  const offer = await getOffer(token);
  const r = offer && await getReplacement(offer.replacementId);
  const b = r && await getBooking(r.bookingId);
  if (!offer || !r || !b) return "invalido";
  if (r.status === "tomada" || r.status === "cerrada") return r.takenBy === offer.professionalId ? "tomada" : "ya_tomada";
  if (answer === "no") {
    await answerOffer(token, "no");
    if ((await offersFor(r.id)).every(o => o.answer === "no")) {
      await updateReplacement(r.id, { status: "sin_reemplazo" });
      await notifyClinic(`Nadie pudo reemplazar: ${b.treatmentName}, ${when(b)}`, [
        `Todos dijeron que no para ${b.name} (${b.treatmentName}, ${when(b)}).`,
        `Hay que contactar a la paciente para cambiar la hora: ${b.phone}${b.email ? ` · ${b.email}` : ""}.`,
      ]);
    }
    return "anotado";
  }
  const p = await getProfessional(offer.professionalId);
  if (!p || !(await canCover(p, b))) { await answerOffer(token, "no"); return "no_puede"; }
  if (!(await takeReplacement(r.id, p.id))) return "ya_tomada";
  await answerOffer(token, "si");
  await reassign(b, p, r);
  return "tomada";
}

export async function assignFromPanel(replacementId: string, professionalId: string): Promise<string> {
  const r = await getReplacement(replacementId);
  const b = r && await getBooking(r.bookingId);
  const p = await getProfessional(professionalId);
  if (!r || !b || !p) return "No encontramos la reserva.";
  if (!(await canCover(p, b))) return `${p.name} no está libre a esa hora.`;
  if (!(await takeReplacement(r.id, p.id))) return "Ese reemplazo ya se resolvió.";
  await reassign(b, p, r);
  return "";
}

async function reassign(b: Booking, to: Professional, r: Replacement) {
  const from = await getProfessional(r.fromProfessionalId);
  if (b.professionalId && b.proGcalEventId) {
    const { removeProCalendarEvent } = await import("./google-oauth");
    await removeProCalendarEvent(b.professionalId, b.proGcalEventId);
  }
  await updateBooking(b.id, { professionalId: to.id, professionalName: to.name, proGcalEventId: "" });
  const updated = (await getBooking(b.id))!;
  await syncBookingEvent(b.id);

  if (b.email && emailReady()) {
    const contact = [process.env.NEXT_PUBLIC_WHATSAPP_LABEL, process.env.NEXT_PUBLIC_EMAIL].filter(Boolean).join(" · ");
    const m = simpleEmail({
      greeting: `Hola ${b.name.split(" ")[0]}:`,
      paragraphs: [
        `Hubo un cambio en tu hora del ${when(b)}: ${from?.name || "tu profesional"} no podrá atenderte, así que te atenderá ${to.name}. El día, la hora y el lugar se mantienen.`,
        `Si prefieres cambiar la hora para atenderte con ${from?.name || "quien elegiste"}, respóndenos este correo${contact ? ` o escríbenos (${contact})` : ""}.`,
      ],
      buttons: [{ label: "Ver mi reserva", href: `${baseUrl()}${resultPath(b)}`, primary: true }],
    });
    await sendEmail({
      to: b.email, subject: `Cambio de profesional para tu hora del ${formatDateLong(b.date).toLowerCase()}`, ...m,
      attachments: [{ filename: "reserva-magnolia-derm.ics", content: bookingIcs(updated), contentType: "text/calendar; charset=utf-8; method=PUBLISH" }],
      idempotencyKey: `cambio-${r.id}`,
    }).catch(e => console.error("Correo de cambio al paciente", b.id, (e as Error).message));
  }
  await notifyClinic(`Reemplazo listo: ${to.name} atiende ${b.treatmentName}, ${when(b)}`, [
    `${to.name} atenderá a ${b.name} (${b.treatmentName}, ${when(b)}) en lugar de ${from?.name || "quien estaba"}.`,
    b.email ? "Ya le avisamos a la paciente por correo." : `La paciente no tiene correo: avísale por teléfono (${b.phone}).`,
  ]);
}

export async function closeReplacementFor(bookingId: string) {
  const r = await openReplacementFor(bookingId);
  if (r) await updateReplacement(r.id, { status: "cerrada", resolvedAt: new Date().toISOString() });
}
