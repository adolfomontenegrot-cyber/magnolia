import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { ensureDb } from "./db";
import { pgOne, pgRun } from "./pg";

const COOKIE = "magnolia_patient";
const SESSION_AGE = 60 * 60 * 2; // 2 horas
const OTP_MS = 10 * 60 * 1000;   // 10 minutos
const MAX_ATTEMPTS = 5;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("Falta SESSION_SECRET.");
  return s;
}

const sign = (value: string) => crypto.createHmac("sha256", secret()).update(value).digest("hex");

/** Genera un código de 6 dígitos (un solo uso, vence en 10 min) e invalida los anteriores del paciente. */
export async function createPatientOtp(patientId: string): Promise<string> {
  await ensureDb();
  const now = Date.now();
  const code = String(crypto.randomInt(100000, 1000000));
  await pgRun("UPDATE patient_otps SET used_at = ? WHERE patient_id = ? AND used_at = 0", [now, patientId]);
  await pgRun("DELETE FROM patient_otps WHERE expires_at < ?", [now - 24 * 60 * 60 * 1000]);
  await pgRun(
    "INSERT INTO patient_otps (id, patient_id, code_hash, expires_at, attempts, used_at, created_at) VALUES (?,?,?,?,0,0,?)",
    [crypto.randomUUID(), patientId, sign(`otp:${patientId}:${code}`), now + OTP_MS, now],
  );
  return code;
}

/** Verifica el código de 6 dígitos del paciente (máximo 5 intentos). */
export async function verifyPatientOtp(patientId: string, rawCode: string): Promise<"ok" | "invalid" | "expired" | "locked"> {
  await ensureDb();
  const now = Date.now();
  const code = rawCode.replace(/\D/g, "");
  const row = await pgOne<{ id: string; code_hash: string; expires_at: string | number; attempts: number }>(
    "SELECT id, code_hash, expires_at, attempts FROM patient_otps WHERE patient_id = ? AND used_at = 0 ORDER BY created_at DESC LIMIT 1",
    [patientId],
  );
  if (!row || Number(row.expires_at) < now) return "expired";
  if (Number(row.attempts) >= MAX_ATTEMPTS) return "locked";
  const expected = Buffer.from(row.code_hash);
  const actual = Buffer.from(sign(`otp:${patientId}:${code}`));
  if (code.length !== 6 || expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    await pgRun("UPDATE patient_otps SET attempts = attempts + 1 WHERE id = ?", [row.id]);
    return Number(row.attempts) + 1 >= MAX_ATTEMPTS ? "locked" : "invalid";
  }
  await pgRun("UPDATE patient_otps SET used_at = ? WHERE id = ?", [now, row.id]);
  return "ok";
}

export async function startPatientSession(patientId: string) {
  const exp = String(Date.now() + SESSION_AGE * 1000);
  const value = `${exp}.${patientId}`;
  (await cookies()).set(COOKIE, `${value}.${sign(value)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_AGE,
  });
}

export async function endPatientSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentPatientId(): Promise<string | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  const i = v.lastIndexOf(".");
  if (i <= 0) return null;
  const value = v.slice(0, i), sig = v.slice(i + 1);
  const dot = value.indexOf(".");
  if (dot <= 0) return null;
  const exp = value.slice(0, dot), pid = value.slice(dot + 1);
  if (!exp || !pid || !sig || Number(exp) < Date.now()) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(value));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return pid;
}

export function maskEmail(email: string): string {
  const [user, dom] = email.trim().split("@");
  if (!user || !dom) return "";
  const head = user.length <= 2 ? user[0] : user.slice(0, 2);
  return `${head}***@${dom}`;
}
