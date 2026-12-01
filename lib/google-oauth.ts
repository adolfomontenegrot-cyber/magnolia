import "server-only";
import crypto from "node:crypto";
import { baseUrl, CLINIC_ADDRESS, CLINIC_NAME } from "./clinic";
import { getProfessionalGoogleAuth, setProfessionalGoogleAuth, updateBooking, type Booking } from "./db";
import { chileToDate } from "./time";

// Login con Google (OAuth 2.0) para profesionales + sincronización automática de citas a su propio Google Calendar ("primary").

const OAUTH_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_TOKEN = "https://oauth2.googleapis.com/token";
const USERINFO = "https://www.googleapis.com/oauth2/v3/userinfo";
const CAL_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const clientId = () => (process.env.GOOGLE_CLIENT_ID || "").trim();
const clientSecret = () => (process.env.GOOGLE_CLIENT_SECRET || "").trim();
export const googleOAuthReady = () => Boolean(clientId() && clientSecret());
export const googleRedirectUri = () => `${baseUrl()}/api/auth/google/callback`;

/* ---- Cifrado del refresh_token en reposo (AES-256-GCM derivado de SESSION_SECRET) ---- */
function encKey(): Buffer {
  const s = process.env.SESSION_SECRET || "";
  if (s.length < 16) throw new Error("Falta SESSION_SECRET para cifrar credenciales de Google.");
  return crypto.createHash("sha256").update(`albar-google:${s}`).digest();
}

export function encryptToken(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function decryptToken(stored: string): string {
  const parts = stored.split(".");
  if (parts.length !== 3) return "";
  try {
    const [ivB, tagB, dataB] = parts.map(p => Buffer.from(p, "base64url"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", encKey(), ivB);
    decipher.setAuthTag(tagB);
    return Buffer.concat([decipher.update(dataB), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

/* ---- Flujo OAuth 2.0 ---- */
export function buildGoogleAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: "openid email profile https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${OAUTH_AUTH}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string): Promise<{ email: string; refreshToken: string; accessToken: string }> {
  const res = await fetch(OAUTH_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: googleRedirectUri(),
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google OAuth token respondió ${res.status}: ${await res.text()}`);
  const tok = await res.json();
  const accessToken = String(tok.access_token || "");
  const refreshToken = String(tok.refresh_token || "");
  if (!accessToken) throw new Error("Google no devolvió access_token.");

  const uRes = await fetch(USERINFO, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!uRes.ok) throw new Error(`Google userinfo respondió ${uRes.status}`);
  const info = await uRes.json();
  const email = String(info.email || "").trim().toLowerCase();
  if (!email || info.email_verified === false) throw new Error("La cuenta de Google no tiene un correo verificado.");
  return { email, refreshToken, accessToken };
}

/* ---- Cache en memoria de access_token por profesional ---- */
const g = globalThis as unknown as { __albarProGToken?: Map<string, { token: string; exp: number }> };
const tokenCache = (g.__albarProGToken ||= new Map());

async function accessTokenForPro(professionalId: string): Promise<string | null> {
  if (!googleOAuthReady() || !professionalId) return null;
  const hit = tokenCache.get(professionalId);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;

  const auth = await getProfessionalGoogleAuth(professionalId);
  if (!auth?.refreshToken) return null;
  const refreshToken = decryptToken(auth.refreshToken);
  if (!refreshToken) return null;

  const res = await fetch(OAUTH_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId(),
      client_secret: clientSecret(),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    console.error("Google refresh_token falló para", professionalId, res.status, await res.text());
    return null;
  }
  const data = await res.json();
  const token = String(data.access_token || "");
  if (!token) return null;
  tokenCache.set(professionalId, { token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 });
  return token;
}

export async function saveProGoogleTokens(professionalId: string, email: string, refreshToken: string) {
  tokenCache.delete(professionalId);
  const existing = await getProfessionalGoogleAuth(professionalId);
  const enc = refreshToken ? encryptToken(refreshToken) : (existing?.refreshToken || "");
  await setProfessionalGoogleAuth(professionalId, email, enc);
}

/* ---- Sincronización de citas al Google Calendar personal del profesional ---- */
function buildPersonalEventBody(b: Booking) {
  const start = chileToDate(b.date, b.start);
  const end = chileToDate(b.date, b.end);
  const panel = `${baseUrl()}/panel?d=${b.date}`;
  return {
    summary: `${b.treatmentName} · ${b.name}`,
    location: `${CLINIC_NAME}, ${CLINIC_ADDRESS}`,
    description: [
      `Paciente: ${b.name}`,
      b.phone && `Teléfono: ${b.phone}`,
      b.email && `Correo: ${b.email}`,
      b.note && `Nota: ${b.note}`,
      `Ver en panel Magnolia Derm: ${panel}`,
    ].filter(Boolean).join("\n"),
    start: { dateTime: start.toISOString(), timeZone: "America/Santiago" },
    end: { dateTime: end.toISOString(), timeZone: "America/Santiago" },
    extendedProperties: { private: { albarBookingId: b.id } },
  };
}

/** Crea, actualiza o elimina la cita en el Google Calendar personal del profesional asignado. Nunca lanza error hacia afuera. */
export async function syncProCalendarEvent(b: Booking): Promise<void> {
  if (!googleOAuthReady() || b.kind !== "paciente" || !b.professionalId) return;
  const token = await accessTokenForPro(b.professionalId);
  if (!token) return;

  const wanted = b.status === "confirmada" || b.status === "en_espera" || b.status === "atendiendose" || b.status === "atendida";
  const eventId = b.proGcalEventId || "";
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  try {
    if (wanted && !eventId) {
      const res = await fetch(CAL_API, { method: "POST", headers, body: JSON.stringify(buildPersonalEventBody(b)), cache: "no-store" });
      if (!res.ok) throw new Error(`POST ${res.status}: ${await res.text()}`);
      const created = await res.json();
      if (created?.id) await updateBooking(b.id, { proGcalEventId: String(created.id) });
    } else if (wanted && eventId) {
      const res = await fetch(`${CAL_API}/${encodeURIComponent(eventId)}`, {
        method: "PATCH", headers, body: JSON.stringify(buildPersonalEventBody(b)), cache: "no-store",
      });
      if (res.status === 404 || res.status === 410) {
        const cRes = await fetch(CAL_API, { method: "POST", headers, body: JSON.stringify(buildPersonalEventBody(b)), cache: "no-store" });
        if (cRes.ok) {
          const created = await cRes.json();
          if (created?.id) await updateBooking(b.id, { proGcalEventId: String(created.id) });
        }
      } else if (!res.ok) {
        throw new Error(`PATCH ${res.status}: ${await res.text()}`);
      }
    } else if (!wanted && eventId) {
      await fetch(`${CAL_API}/${encodeURIComponent(eventId)}`, { method: "DELETE", headers, cache: "no-store" });
      await updateBooking(b.id, { proGcalEventId: "" });
    }
  } catch (e) {
    console.error("Google Calendar personal (cita)", b.id, b.professionalId, (e as Error).message);
  }
}

/** Quita el evento del calendario personal de un profesional (al borrar o reasignar la cita). */
export async function removeProCalendarEvent(professionalId: string, eventId: string): Promise<void> {
  if (!googleOAuthReady() || !professionalId || !eventId) return;
  const token = await accessTokenForPro(professionalId);
  if (!token) return;
  try {
    await fetch(`${CAL_API}/${encodeURIComponent(eventId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch (e) {
    console.error("Google Calendar personal (borrar)", professionalId, (e as Error).message);
  }
}

/** Lee los bloques ocupados del Google Calendar personal ("primary") del profesional conectado por OAuth.
 *  Ignora eventos marcados como "Disponible" (transparent) y los propios eventos creados por ALBAR.
 *  Devuelve null si el profesional no tiene Gmail conectado o si Google falla. */
export async function listProCalendarBusy(
  professionalId: string,
  from: Date,
  to: Date,
): Promise<{ start: Date; end: Date; title: string }[] | null> {
  if (!googleOAuthReady() || !professionalId) return null;
  const token = await accessTokenForPro(professionalId);
  if (!token) return null;
  try {
    const qs = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
    });
    const res = await fetch(`${CAL_API}?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("Google Calendar personal (leer)", professionalId, res.status, await res.text());
      return null;
    }
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const out: { start: Date; end: Date; title: string }[] = [];
    for (const ev of items) {
      if (!ev || ev.status === "cancelled") continue;
      if (ev.transparency === "transparent") continue;
      if (ev.extendedProperties?.private?.albarBookingId) continue;
      let start: Date | null = null;
      let end: Date | null = null;
      if (ev.start?.dateTime && ev.end?.dateTime) {
        start = new Date(String(ev.start.dateTime));
        end = new Date(String(ev.end.dateTime));
      } else if (ev.start?.date && ev.end?.date) {
        start = chileToDate(String(ev.start.date), "00:00");
        end = chileToDate(String(ev.end.date), "00:00");
      }
      if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) continue;
      out.push({ start, end, title: String(ev.summary || "Ocupado (Google)").slice(0, 80) });
    }
    return out;
  } catch (e) {
    console.error("Google Calendar personal (leer)", professionalId, (e as Error).message);
    return null;
  }
}
