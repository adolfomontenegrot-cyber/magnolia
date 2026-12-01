import "server-only";
import { syncBookingEvent } from "./agenda";
import { bookingIcs } from "./calendar";
import { claimConfirmationNotice, getTracking, releaseConfirmationNotice, type Booking } from "./db";
import { emailReady, sendEmail } from "./email";
import { confirmationEmail } from "./emails/confirmation";
import { simpleEmail } from "./emails/staff";
import { CLINIC_ADDRESS, CLINIC_NAME, baseUrl, mapsUrl, resultPath } from "./clinic";
import { clp, formatDateLong } from "./time";
import { eventIds, sendMetaEvent } from "./meta";

/**
 * Avisos al confirmarse una reserva: correo al paciente con el .ics y evento "Purchase" a Meta.
 * Se puede llamar varias veces (aviso de Flow/Mercado Pago, regreso del paciente): solo se envía una vez.
 */
export async function onBookingConfirmed(b: Booking): Promise<void> {
  if (b.status !== "confirmada") return;
  await syncBookingEvent(b.id);
  if (!(await claimConfirmationNotice(b.id))) return;
  if (b.kind === "arriendo") return onRentalConfirmed(b);

  const meta = sendMetaEvent("Purchase", b, await getTracking(b.id), eventIds.purchase(b.id))
    .catch(e => console.error("Meta (Purchase)", b.id, (e as Error).message));

  let emailFailed = false;
  if (b.email && emailReady()) {
    try {
      const m = confirmationEmail(b);
      await sendEmail({
        to: b.email, subject: m.subject, html: m.html, text: m.text,
        attachments: [{ filename: "reserva-magnolia-derm.ics", content: bookingIcs(b), contentType: "text/calendar; charset=utf-8; method=PUBLISH" }],
        idempotencyKey: `confirmacion-${b.id}`,
      });
    } catch (e) {
      emailFailed = true;
      console.error("Correo de confirmación", b.id, (e as Error).message);
    }
  } else if (b.email) {
    console.info(`Correo no configurado (falta RESEND_API_KEY o EMAIL_FROM): no se envió la confirmación de ${b.id}.`);
  }

  await meta;
  if (emailFailed) await releaseConfirmationNotice(b.id);
}

/** Correo automático al paciente cuando una reserva confirmada es cancelada desde el panel. */
export async function onBookingCancelled(b: Booking): Promise<void> {
  if (!b.email || !emailReady()) return;
  const when = `${formatDateLong(b.date).toLowerCase()} a las ${b.start}`;
  const m = simpleEmail({
    greeting: `Hola ${b.name.split(" ")[0]}:`,
    paragraphs: [
      `Tu hora de ${b.treatmentName} programada para el ${when} en ${CLINIC_NAME} fue cancelada.`,
      "Si deseas reagendar para otro día u horario, puedes reservar nuevamente desde nuestra web o responder este correo.",
    ],
    buttons: [{ label: "Reservar nueva hora", href: `${baseUrl()}/reservar`, primary: true }],
  });
  await sendEmail({
    to: b.email,
    subject: `Hora cancelada: ${b.treatmentName} (${formatDateLong(b.date).toLowerCase()})`,
    ...m,
    idempotencyKey: `cancelacion-${b.id}-${b.date}-${b.start}`,
  }).catch(e => console.error("Correo de cancelación", b.id, (e as Error).message));
}

/** Arriendo pagado: correo al profesional con el .ics y aviso a quien administra los arriendos. */
async function onRentalConfirmed(b: Booking): Promise<void> {
  const when = `${formatDateLong(b.date)}, ${b.start} a ${b.end}`;
  if (b.email && emailReady()) {
    const m = simpleEmail({
      greeting: `Hola ${b.name.split(" ")[0]}:`,
      paragraphs: [
        "Tu arriendo de box está confirmado.",
        `Día y horario: ${when}.`,
        `Dónde: ${CLINIC_NAME}, ${CLINIC_ADDRESS}.`,
        `Pagado: ${clp(b.price)}.`,
        "Va adjunto el archivo de calendario (.ics). Si necesitas cambiar algo, responde este correo.",
      ],
      buttons: [{ label: "Ver mi arriendo", href: `${baseUrl()}${resultPath(b)}`, primary: true }, { label: "Cómo llegar", href: mapsUrl() }],
    });
    try {
      await sendEmail({
        to: b.email, subject: `Arriendo confirmado: ${formatDateLong(b.date).toLowerCase()}, ${b.start}–${b.end}`, ...m,
        attachments: [{ filename: "arriendo-magnolia-derm.ics", content: bookingIcs(b), contentType: "text/calendar; charset=utf-8; method=PUBLISH" }],
        idempotencyKey: `arriendo-${b.id}`,
      });
    } catch (e) {
      console.error("Correo de arriendo", b.id, (e as Error).message);
      await releaseConfirmationNotice(b.id);
      return;
    }
  }
  const admin = process.env.RENTAL_NOTIFY_EMAIL || process.env.EMAIL_REPLY_TO || process.env.NEXT_PUBLIC_EMAIL;
  if (admin && emailReady()) {
    const m = simpleEmail({
      greeting: "Nuevo arriendo pagado:",
      paragraphs: [`${b.name} · ${when} · ${clp(b.price)}.`, `Teléfono: ${b.phone} · Correo: ${b.email}${b.note ? ` · Nota: ${b.note}` : ""}`, "Ya quedó anotado en Box Magnolia."],
      buttons: [{ label: "Ver en el panel", href: `${baseUrl()}/panel?d=${b.date}`, primary: true }],
    });
    await sendEmail({ to: admin, subject: `Arriendo pagado: ${b.name}, ${formatDateLong(b.date).toLowerCase()} ${b.start}`, ...m, idempotencyKey: `arriendo-aviso-${b.id}` })
      .catch(e => console.error("Aviso de arriendo", b.id, (e as Error).message));
  }
}
