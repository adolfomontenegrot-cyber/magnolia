import "server-only";
import { headers } from "next/headers";

// Límite simple de intentos por IP, en memoria (el sitio corre en un solo servidor).
// Sirve para frenar a quien prueba contraseñas o toma muchas horas sin pagar.

const g = globalThis as unknown as { __albarLimits?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__albarLimits ||= new Map<string, number[]>());

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "local";
}

/** Registra un intento y dice si se pasó del máximo en la ventana de tiempo. */
export function tooMany(key: string, max: number, windowMs: number, record = true): boolean {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (record) list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < 3600_000)) hits.delete(k);
  return list.length > max;
}

export function clearHits(key: string) { hits.delete(key); }
