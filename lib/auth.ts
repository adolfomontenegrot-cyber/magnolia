import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ensureDb, getProfessional } from "./db";
import { pgOne, pgRun } from "./pg";

const COOKIE = "magnolia_panel";
const MAX_AGE = 60 * 60 * 12; // 12 horas

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("Falta SESSION_SECRET en .env.local (mínimo 16 caracteres).");
  return s;
}

const sign = (value: string) => crypto.createHmac("sha256", secret()).update(value).digest("hex");

export const passwordConfigured = () => Boolean((process.env.ADMIN_PASSWORD || "").trim());

export function checkPassword(raw: string): boolean {
  // Se ignoran espacios al inicio o al final: el teclado del teléfono o un copiar/pegar suelen agregarlos.
  const expected = (process.env.ADMIN_PASSWORD || "").trim();
  const input = raw.trim();
  if (!expected) return false;
  const a = Buffer.from(sign(input)), b = Buffer.from(sign(expected));
  return crypto.timingSafeEqual(a, b);
}

/* Claves de cada profesional (para las notas clínicas). Se guardan cifradas con scrypt, nunca en texto. */
export function hashPassword(raw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(raw.trim(), salt, 32).toString("hex")}`;
}
function verifyHash(raw: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = crypto.scryptSync(raw.trim(), salt, 32), b = Buffer.from(hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export async function setProfessionalPassword(id: string, raw: string) {
  await ensureDb();
  await pgRun("UPDATE professionals SET password_hash = ? WHERE id = ?", [raw ? hashPassword(raw) : "", id]);
}
export async function professionalHasPassword(id: string): Promise<boolean> {
  await ensureDb();
  const r = await pgOne<{ password_hash?: string }>("SELECT password_hash FROM professionals WHERE id = ?", [id]);
  return !!r?.password_hash;
}
export async function professionalHasGoogle(id: string): Promise<boolean> {
  await ensureDb();
  const r = await pgOne<{ google_refresh_token?: string }>("SELECT google_refresh_token FROM professionals WHERE id = ?", [id]);
  return !!r?.google_refresh_token;
}
export async function checkProfessionalPassword(id: string, raw: string): Promise<boolean> {
  await ensureDb();
  const r = await pgOne<{ password_hash?: string }>("SELECT password_hash FROM professionals WHERE id = ?", [id]);
  return !!r?.password_hash && verifyHash(raw, r.password_hash);
}

/** Quién está en el panel: recepción (clave general) o un profesional con su propia clave o Gmail. */
export type StaffUser = { kind: "admin"; id: "admin"; name: string } | { kind: "pro"; id: string; name: string };

export async function startSession(user = "admin") {
  const exp = String(Date.now() + MAX_AGE * 1000);
  const value = `${exp}.${user}`;
  (await cookies()).set(COOKIE, `${value}.${sign(value)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<StaffUser | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  const i = v.lastIndexOf(".");
  const value = v.slice(0, i), sig = v.slice(i + 1);
  const [exp, user] = value.split(".");
  if (!exp || !user || !sig || Number(exp) < Date.now()) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(value));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (user === "admin") return { kind: "admin", id: "admin", name: "Recepción" };
  if (!user.startsWith("pro:")) return null;
  const p = await getProfessional(user.slice(4));
  if (!p || !p.active) return null;
  const [hasPw, hasGoogle] = await Promise.all([professionalHasPassword(p.id), professionalHasGoogle(p.id)]);
  if (!hasPw && !hasGoogle) return null;
  return { kind: "pro", id: p.id, name: p.name };
}

export async function isStaff(): Promise<boolean> {
  return !!(await currentUser());
}

export async function requireStaff(): Promise<StaffUser> {
  const u = await currentUser();
  if (!u) redirect("/panel/login");
  return u;
}

/** Configuración de la clínica (precios, horarios, equipo, inventario, ventas): solo recepción. */
export async function requireAdmin(): Promise<StaffUser & { kind: "admin" }> {
  const u = await requireStaff();
  if (u.kind !== "admin") redirect("/panel");
  return u as StaffUser & { kind: "admin" };
}

/** Bloquear o desbloquear los box completos: recepción y los profesionales autorizados. */
const CHAIR_MANAGERS = ["constanza", "constanza-angulo", "odontologa", "adolfo"];
export function canManageChair(user: StaffUser): boolean {
  return user.kind === "admin" || CHAIR_MANAGERS.includes(user.id);
}

/** Notas clínicas: solo un profesional que entró con su propia clave. */
export async function requireClinician(): Promise<StaffUser & { kind: "pro" }> {
  const u = await requireStaff();
  if (u.kind !== "pro") throw new Error("Solo los profesionales con su clave pueden ver o escribir notas clínicas.");
  return u;
}
