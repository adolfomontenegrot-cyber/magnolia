import "server-only";
import crypto from "node:crypto";
import { chileToDate } from "./time";

// Google Calendar por su API REST, con una cuenta de servicio (un "usuario robot" de Google).
// Cada calendario se comparte con el correo de la cuenta de servicio; así no se usa la contraseña de nadie.

const API = "https://www.googleapis.com/calendar/v3";
export const gcalReady = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY);
export const chairCalendarId = () => process.env.GOOGLE_CHAIR_CALENDAR_ID || "";
/** Calendario "Turnos ALBAR": cada evento es un turno; su título dice de quién es ("Maka", "Adolfo"). */
export const shiftsCalendarId = () => process.env.GOOGLE_SHIFTS_CALENDAR_ID || "";
export const serviceAccountEmail = () => process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "";

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({
    iss: serviceAccountEmail(), scope: "https://www.googleapis.com/auth/calendar",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })}`;
  // Acepta la clave pegada con o sin comillas, y con saltos de línea reales o escritos como \n.
  const key = (process.env.GOOGLE_PRIVATE_KEY || "").trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  const jwt = `${unsigned}.${crypto.sign("RSA-SHA256", Buffer.from(unsigned), key).toString("base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google (token) respondió ${res.status}: ${await res.text()}`);
  const data = await res.json();
  cached = { token: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return cached.token;
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
  });
}
async function apiJson(path: string, init: RequestInit = {}) {
  const res = await api(path, init);
  if (!res.ok) throw new Error(`Google Calendar respondió ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const cal = (id: string) => `/calendars/${encodeURIComponent(id)}`;

export type GEvent = { id: string; title: string; start: Date; end: Date; bookingId: string; allDay: boolean };

/** Eventos de un calendario entre dos fechas. Sin includeFree, se omiten los marcados como "Disponible". */
export async function listEvents(calendarId: string, from: Date, to: Date, { includeFree = false } = {}): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", maxResults: "2500", timeZone: "America/Santiago" });
    if (pageToken) q.set("pageToken", pageToken);
    const data = await apiJson(`${cal(calendarId)}/events?${q}`);
    for (const e of data.items || []) {
      if (e.status === "cancelled" || (!includeFree && e.transparency === "transparent")) continue;
      // Días completos: el día entero en hora de Chile.
      const start = e.start?.dateTime ? new Date(e.start.dateTime) : allDay(e.start?.date);
      const end = e.end?.dateTime ? new Date(e.end.dateTime) : allDay(e.end?.date);
      if (!start || !end) continue;
      out.push({ id: e.id, title: String(e.summary || "Ocupado"), start, end, bookingId: String(e.extendedProperties?.private?.albarBookingId || ""), allDay: !e.start?.dateTime });
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return out;
}
/** Medianoche de Chile del día indicado (para eventos de día completo). */
const allDay = (date?: string): Date | null => (date ? chileToDate(date, "00:00") : null);

/** Bloques ocupados de varios calendarios (basta con que los compartan como "ver solo libre/ocupado"). */
export async function freeBusy(calendarIds: string[], from: Date, to: Date): Promise<Record<string, { start: Date; end: Date }[] | null>> {
  if (!calendarIds.length) return {};
  const data = await apiJson("/freeBusy", {
    method: "POST",
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), timeZone: "America/Santiago", items: calendarIds.map(id => ({ id })) }),
  });
  const byLower = new Map<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }>();
  for (const [k, v] of Object.entries((data.calendars || {}) as Record<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }>)) {
    byLower.set(k.toLowerCase(), v);
  }
  const out: Record<string, { start: Date; end: Date }[] | null> = {};
  for (const id of calendarIds) {
    const c = data.calendars?.[id] || byLower.get(id.toLowerCase());
    if (!c || c.errors?.length) { console.error("Google Calendar: no se pudo leer", id, JSON.stringify(c?.errors || "sin datos")); out[id] = null; continue; }
    out[id] = (c.busy || []).map((b: { start: string; end: string }) => ({ start: new Date(b.start), end: new Date(b.end) }));
  }
  return out;
}

export type EventInput = { title: string; description: string; start: Date; end: Date; bookingId: string; colorId?: string };
const body = (e: EventInput) => JSON.stringify({
  summary: e.title, description: e.description,
  start: { dateTime: e.start.toISOString(), timeZone: "America/Santiago" },
  end: { dateTime: e.end.toISOString(), timeZone: "America/Santiago" },
  extendedProperties: { private: { albarBookingId: e.bookingId } },
  ...(e.colorId ? { colorId: e.colorId } : {}),
});

export async function insertEvent(calendarId: string, e: EventInput): Promise<string> {
  return (await apiJson(`${cal(calendarId)}/events`, { method: "POST", body: body(e) })).id;
}
export async function updateEvent(calendarId: string, eventId: string, e: EventInput): Promise<"ok" | "missing"> {
  const res = await api(`${cal(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "PUT", body: body(e) });
  if (res.status === 404 || res.status === 410) return "missing";
  if (!res.ok) throw new Error(`Google Calendar respondió ${res.status}: ${await res.text()}`);
  return "ok";
}
export async function deleteEvent(calendarId: string, eventId: string): Promise<void> {
  const res = await api(`${cal(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google Calendar respondió ${res.status}: ${await res.text()}`);
}
