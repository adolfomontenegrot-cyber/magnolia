import { CLINIC_ADDRESS, CLINIC_NAME, baseUrl, resultPath } from "./clinic";
import type { Booking } from "./db";
import { chileToDate } from "./time";

// Evento de calendario de una reserva: archivo .ics (Apple, Outlook, Google) y enlace directo a Google Calendar.

type CalBooking = Pick<Booking, "id" | "treatmentName" | "professionalName" | "date" | "start" | "end" | "source">;

function event(b: CalBooking) {
  const title = b.source === "web-maka" && b.professionalName ? `${b.treatmentName} · ${b.professionalName}` : `${b.treatmentName} · ALBAR`;
  const details = [
    b.professionalName && `Te atiende: ${b.professionalName}`,
    `Lugar: ${CLINIC_NAME}, ${CLINIC_ADDRESS}`,
    "Si no puedes venir, avísanos para liberar la hora.",
    `Tu reserva: ${baseUrl()}${resultPath(b)}`,
  ].filter(Boolean).join("\n");
  return { title, details, location: `${CLINIC_NAME}, ${CLINIC_ADDRESS}`, start: chileToDate(b.date, b.start), end: chileToDate(b.date, b.end) };
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Corta las líneas largas como pide el formato iCalendar (máximo 75 bytes por línea). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function bookingIcs(b: CalBooking): string {
  const e = event(b);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ALBAR//Reservas//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${b.id}@albar`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(e.details)}`,
    `LOCATION:${esc(e.location)}`,
    `URL:${baseUrl()}${resultPath(b)}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "TRIGGER:-PT2H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(b: CalBooking): string {
  const e = event(b);
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}`, details: e.details, location: e.location, ctz: "America/Santiago" });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export const icsPath = (id: string) => `/api/reservas/${id}/calendario`;
