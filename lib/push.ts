import "server-only";
import webpush from "web-push";
import { CLINIC_ADDRESS, CLINIC_NAME, baseUrl, mapsUrl, resultPath } from "./clinic";
import { bookingsToRemind, deletePushSubscription, listPushSubscriptions, markReminded, subscriptionsForBooking, type PushSub } from "./db";
import { emailReady, sendEmail } from "./email";
import { simpleEmail } from "./emails/staff";
import { addDays, formatDateLong, todayCL } from "./time";

export const pushReady = () => !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

let configured = false;
function setup() {
  if (configured) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contacto@magnoliaderm.cl", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
}

type Payload = { title: string; body: string; url?: string; tag?: string };

/** Envía una notificación. Borra la suscripción si el teléfono ya no la acepta. Devuelve true si salió. */
export async function sendPush(sub: PushSub, payload: Payload): Promise<boolean> {
  if (!pushReady()) return false;
  setup();
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await deletePushSubscription(sub.endpoint);
    else console.error("Push falló", code, (e as Error).message);
    return false;
  }
}

/** Envía el recordatorio (correo Resend + notificación push) a quienes tienen hora mañana. No repite. */
export async function sendTomorrowReminders(): Promise<{ bookings: number; sent: number; emails: number }> {
  const tomorrow = addDays(todayCL(), 1);
  const list = await bookingsToRemind(tomorrow);
  let sent = 0;
  let emails = 0;
  for (const b of list) {
    let delivered = false;
    const subs = await subscriptionsForBooking(b.id);
    for (const s of subs) {
      if (await sendPush(s, {
        title: "Mañana tienes hora en Magnolia Derm",
        body: `${b.treatmentName} a las ${b.start}. Si no puedes venir, avísanos para liberar la hora.`,
        url: `/reservar/resultado?b=${b.id}`,
        tag: `recordatorio-${b.id}`,
      })) { sent++; delivered = true; }
    }
    if (b.email && emailReady()) {
      const m = simpleEmail({
        greeting: `Hola ${b.name.split(" ")[0]}:`,
        paragraphs: [
          `Te recordamos tu hora de mañana en ${CLINIC_NAME}:`,
          `${b.treatmentName} · ${formatDateLong(b.date)} a las ${b.start}${b.professionalName ? ` con ${b.professionalName}` : ""}.`,
          `Dirección: ${CLINIC_ADDRESS}.`,
          "Si necesitas reagendar o avisarnos algo, responde este correo o escríbenos por WhatsApp.",
        ],
        buttons: [
          { label: "Ver mi reserva", href: `${baseUrl()}${resultPath(b)}`, primary: true },
          { label: "Cómo llegar", href: mapsUrl() },
        ],
      });
      try {
        await sendEmail({
          to: b.email,
          subject: `Recordatorio: mañana ${b.start} en Magnolia Derm (${b.treatmentName})`,
          ...m,
          idempotencyKey: `recordatorio-${b.id}`,
        });
        emails++;
        delivered = true;
      } catch (e) {
        console.error("Correo de recordatorio", b.id, (e as Error).message);
      }
    }
    if (delivered) await markReminded(b.id);
  }
  return { bookings: list.length, sent, emails };
}

/** Aviso general (promociones, novedades) a quienes aceptaron recibirlos. */
export async function broadcast(payload: Payload): Promise<{ total: number; sent: number }> {
  const subs = await listPushSubscriptions({ promosOnly: true });
  let sent = 0;
  for (const s of subs) if (await sendPush(s, payload)) sent++;
  return { total: subs.length, sent };
}
