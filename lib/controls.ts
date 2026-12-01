import "server-only";
import { baseUrl } from "./clinic";
import { emailReady, sendEmail } from "./email";
import { sendPush } from "./push";
import { controlReminded, controlsDue, markControlReminded, patientSubscriptions } from "./records";
import { addDays, formatDateLong, todayCL } from "./time";

export async function sendControlReminders(): Promise<{ due: number; sent: number }> {
  const today = todayCL(), limit = addDays(today, 3);
  const all = await controlsDue();
  const list = [];
  for (const c of all) {
    if (c.date >= today && c.date <= limit && !c.hasLaterBooking && !(await controlReminded(c.formId))) list.push(c);
  }
  let sent = 0;
  for (const c of list) {
    const when = formatDateLong(c.date).toLowerCase();
    const first = c.patientName.split(" ")[0];
    const channels: string[] = [];
    for (const sub of await patientSubscriptions(c.patientId)) {
      if (await sendPush(sub, { title: "Te toca control en Magnolia Derm", body: `${first}, tu control es el ${when}. Agenda tu hora en la app.`, url: "/reservar/evaluacion", tag: `control-${c.formId}` })) channels.push("app");
    }
    if (c.email && emailReady()) {
      try {
        await sendEmail({
          to: c.email, subject: "Te toca control en Magnolia Derm", idempotencyKey: `control-${c.formId}`,
          text: `Hola ${first}, ${c.professionalName} te dejó control para el ${when}. Agenda tu hora aquí: ${baseUrl()}/reservar o respóndenos este correo.`,
          html: `<p>Hola ${first},</p><p>${c.professionalName} te dejó control para el <b>${when}</b>.</p><p><a href="${baseUrl()}/reservar">Agenda tu hora aquí</a> o responde este correo.</p><p>Magnolia Derm</p>`,
        });
        channels.push("correo");
      } catch (e) { console.error("Correo de control falló", (e as Error).message); }
    }
    if (channels.length) { await markControlReminded(c.formId, [...new Set(channels)].join("+")); sent++; }
  }
  return { due: list.length, sent };
}
