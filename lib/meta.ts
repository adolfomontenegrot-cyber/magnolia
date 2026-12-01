import "server-only";
import crypto from "node:crypto";
import type { Booking, Tracking } from "./db";

// API de Conversiones de Meta: envía los eventos desde el servidor, para que cuenten aunque el navegador bloquee el Pixel.
// Cada evento lleva el mismo id que el del Pixel en el navegador, así Meta no lo cuenta dos veces.
// Solo se envía si la persona aceptó las cookies de medición. No se envía el nombre del tratamiento ni los comentarios del paciente.

const pixelId = () => process.env.NEXT_PUBLIC_META_PIXEL_ID || "";
export const capiReady = () => !!(pixelId() && process.env.META_CAPI_TOKEN);

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const clean = (s: string) => s.trim().toLowerCase();

/** Teléfono en formato internacional sin "+" (Chile: 9 dígitos → 56 + número). */
export function normalizePhone(p: string): string {
  let d = p.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) d = "56" + d;
  return d;
}

export const eventIds = {
  initiateCheckout: (id: string) => `ic-${id}`,
  purchase: (id: string) => `purchase-${id}`,
};

type EventName = "InitiateCheckout" | "Purchase";

export async function sendMetaEvent(name: EventName, b: Booking, t: Tracking, eventId: string): Promise<void> {
  if (!capiReady() || !t.consent) return;
  const parts = b.name.trim().split(/\s+/);
  const user_data: Record<string, unknown> = {
    em: b.email ? [sha(clean(b.email))] : undefined,
    ph: b.phone ? [sha(normalizePhone(b.phone))] : undefined,
    fn: parts[0] ? [sha(clean(parts[0]))] : undefined,
    ln: parts.length > 1 ? [sha(clean(parts[parts.length - 1]))] : undefined,
    country: [sha("cl")],
    external_id: b.email ? [sha(clean(b.email))] : undefined,
    client_ip_address: t.ip || undefined,
    client_user_agent: t.ua || undefined,
    fbp: t.fbp || undefined,
    fbc: t.fbc || undefined,
  };
  const body = {
    data: [{
      event_name: name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      action_source: "website",
      event_source_url: t.url || undefined,
      user_data,
      custom_data: { currency: "CLP", value: b.deposit, content_ids: [b.treatmentId], content_type: "product" },
    }],
    ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
  };
  const version = process.env.META_GRAPH_VERSION || "v23.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${pixelId()}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store",
  });
  if (!res.ok) throw new Error(`Meta respondió ${res.status}: ${await res.text()}`);
}
