import { googleCalendarUrl, icsPath } from "../calendar";
import { CLINIC_ADDRESS, CLINIC_NAME, baseUrl, mapsUrl, resultPath } from "../clinic";
import type { Booking } from "../db";
import { clp, formatDateLong } from "../time";

// Correo de "hora confirmada" que recibe el paciente al pagar el abono.

const h = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const C = { bg: "#f4f1ea", card: "#ffffff", ink: "#1d2a20", muted: "#5d6b60", line: "#e3ded2", accent: "#375a3b", accentInk: "#ffffff" };

export function confirmationEmail(b: Booking) {
  const maka = b.source === "web-maka";
  const first = b.name.trim().split(/\s+/)[0] || b.name;
  const when = `${formatDateLong(b.date)}, ${b.start} a ${b.end} hrs`;
  const rest = Math.max(0, b.price - b.deposit);
  const contact = [process.env.NEXT_PUBLIC_WHATSAPP_LABEL, process.env.NEXT_PUBLIC_EMAIL].filter(Boolean).join(" · ");
  const links = {
    booking: `${baseUrl()}${resultPath(b)}`,
    google: googleCalendarUrl(b),
    ics: `${baseUrl()}${icsPath(b.id)}`,
    maps: mapsUrl(),
  };

  const subject = maka
    ? `Tu ${b.treatmentName.toLowerCase()} con ${b.professionalName || "la Dra. Makarena Berenguela"} está confirmada`
    : `Tu hora en ALBAR está confirmada: ${formatDateLong(b.date).toLowerCase()}, ${b.start}`;
  const intro = maka ? "Tu hora está confirmada. Te espero." : "Tu hora está confirmada. Te esperamos.";

  const rows: [string, string][] = [
    ["Tratamiento", h(b.treatmentName)],
    ...(b.professionalName ? [["Te atiende", h(b.professionalName)] as [string, string]] : []),
    ["Día y hora", h(when)],
    ["Dónde", `${h(CLINIC_NAME)}<br>${h(CLINIC_ADDRESS)}<br><a href="${h(links.maps)}" style="color:${C.accent}">Ver en el mapa</a>`],
    ["Abono pagado", clp(b.deposit)],
    ...(rest > 0 ? [["Pagas en la clínica", clp(rest)] as [string, string]] : []),
  ];

  const button = (href: string, label: string, primary = false) =>
    `<a href="${h(href)}" style="display:inline-block;margin:4px 6px 4px 0;padding:11px 18px;border-radius:2px;text-decoration:none;font-weight:600;font-size:14px;${
      primary ? `background:${C.accent};color:${C.accentInk};` : `border:1px solid ${C.line};color:${C.ink};`}">${label}</a>`;

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:${C.bg};font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${C.ink}">
<div style="display:none;max-height:0;overflow:hidden">${h(when)} · ${h(CLINIC_ADDRESS)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.card};border:1px solid ${C.line};border-radius:4px">
<tr><td style="padding:28px 28px 8px">
  <img src="${baseUrl()}/brand/wordmark-dark.png" alt="ALBAR" width="120" style="display:block;margin-bottom:20px">
  <h1 style="font-size:24px;font-weight:500;margin:0 0 8px">Hola ${h(first)}:</h1>
  <p style="margin:0 0 20px;color:${C.muted};font-size:15px;line-height:1.5">${intro}</p>
</td></tr>
<tr><td style="padding:0 28px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.45">
    ${rows.map(([k, v]) => `<tr><td style="padding:10px 0;border-top:1px solid ${C.line};color:${C.muted};width:38%;vertical-align:top">${k}</td><td style="padding:10px 0;border-top:1px solid ${C.line};vertical-align:top">${v}</td></tr>`).join("")}
  </table>
</td></tr>
<tr><td style="padding:20px 28px 4px">
  <p style="margin:0 0 8px;font-size:14px;font-weight:600">Agrégala a tu calendario</p>
  ${button(links.google, "Google Calendar", true)}${button(links.ics, "iPhone / Outlook")}
  <p style="margin:8px 0 0;font-size:12px;color:${C.muted}">También va adjunta como archivo .ics: ábrelo para agregarla.</p>
</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:${C.muted}">
  Si no puedes venir, avísanos con anticipación para liberar la hora${contact ? `: ${h(contact)}` : "."}<br>
  <a href="${h(links.booking)}" style="color:${C.accent}">Ver mi reserva</a>
</td></tr>
</table>
<p style="font-size:11px;color:${C.muted};margin:16px 0 0">${h(CLINIC_NAME)} · ${h(CLINIC_ADDRESS)}</p>
</td></tr></table></body></html>`;

  const text = [
    `Hola ${first}:`, "", intro, "",
    `Tratamiento: ${b.treatmentName}`,
    b.professionalName ? `Te atiende: ${b.professionalName}` : null,
    `Día y hora: ${when}`,
    `Dónde: ${CLINIC_NAME}, ${CLINIC_ADDRESS}`,
    `Mapa: ${links.maps}`,
    `Abono pagado: ${clp(b.deposit)}`,
    rest > 0 ? `Pagas en la clínica: ${clp(rest)}` : null,
    "", `Agregar a Google Calendar: ${links.google}`, `Agregar a iPhone / Outlook: ${links.ics}`,
    "", `Si no puedes venir, avísanos con anticipación para liberar la hora.${contact ? ` ${contact}` : ""}`,
    `Ver mi reserva: ${links.booking}`,
  ].filter(x => x !== null).join("\n");

  return { subject, html, text };
}
