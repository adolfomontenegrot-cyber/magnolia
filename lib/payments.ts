import "server-only";
import crypto from "node:crypto";
import { baseUrl, resultPath } from "./clinic";
import { getBooking, getSettings, updateBooking, type Booking } from "./db";
import { onBookingConfirmed } from "./notify";
import { clashes, occupiedOn, roomCapacity } from "./slots";
import { toMin } from "./time";

// Integración con Flow.cl (pasarela principal si están FLOW_API_KEY y FLOW_SECRET_KEY)
// y Mercado Pago Checkout Pro (respaldo si está MP_ACCESS_TOKEN).
// Sin ninguna credencial configurada, la app usa pago simulado en local.

const MP_API = "https://api.mercadopago.com";
const flowApi = () => (process.env.FLOW_SANDBOX === "1" ? "https://sandbox.flow.cl/api" : "https://www.flow.cl/api");

export type PaymentGateway = "flow" | "mp";
export { baseUrl, resultPath };
export const flowLive = () => Boolean((process.env.FLOW_API_KEY || "").trim() && (process.env.FLOW_SECRET_KEY || "").trim());
export const mpLive = () => Boolean((process.env.MP_ACCESS_TOKEN || "").trim());
export const paymentsLive = () => flowLive() || mpLive();
export const availableGateways = (): PaymentGateway[] => [
  ...(flowLive() ? (["flow"] as const) : []),
  ...(mpLive() ? (["mp"] as const) : []),
];

/** Monto a cobrar online: precio completo en tratamientos de valor fijo; abono en tratamientos "Desde". */
export const onlineAmount = (t: { price: number; fromPrice: boolean }, settingsDeposit: number) =>
  t.fromPrice ? Math.min(settingsDeposit, t.price) : t.price;

/** El pago simulado está permitido en local; en el sitio publicado solo si se activa a propósito para probar. */
export const simulationAllowed = () => process.env.NODE_ENV !== "production" || process.env.SIMULATED_PAYMENTS === "1";

/* ---- Flow.cl (API REST, firma HMAC-SHA256) ---- */
function signFlow(params: Record<string, string>): string {
  const secret = (process.env.FLOW_SECRET_KEY || "").trim();
  const payload = Object.keys(params).sort().map(k => `${k}${params[k]}`).join("");
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

async function flowPost(pathname: string, params: Record<string, string>) {
  const body = new URLSearchParams({ ...params, s: signFlow(params) });
  const res = await fetch(flowApi() + pathname, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Flow respondió ${res.status}: ${await res.text()}`);
  return res.json();
}

async function flowGet(pathname: string, params: Record<string, string>) {
  const qs = new URLSearchParams({ ...params, s: signFlow(params) });
  const res = await fetch(`${flowApi()}${pathname}?${qs.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Flow respondió ${res.status}: ${await res.text()}`);
  return res.json();
}

async function flowCheckoutUrl(b: Booking): Promise<string> {
  const apiKey = (process.env.FLOW_API_KEY || "").trim();
  const fallbackEmail = (process.env.NEXT_PUBLIC_EMAIL || process.env.EMAIL_REPLY_TO || "contacto@magnoliaderm.cl").trim();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) ? b.email : fallbackEmail;
  const secondsLeft = b.expiresAt ? Math.max(300, Math.round((new Date(b.expiresAt).getTime() - Date.now()) / 1000)) : 900;
  const full = b.deposit >= b.price;
  const params: Record<string, string> = {
    apiKey,
    commerceOrder: b.id,
    subject: b.kind === "arriendo" ? `Arriendo box Magnolia Derm (${b.duration / 60} h)` : full ? `Magnolia Derm: ${b.treatmentName}` : `Abono Magnolia Derm: ${b.treatmentName}`,
    currency: "CLP",
    amount: String(Math.round(b.deposit)),
    email,
    urlConfirmation: `${baseUrl()}/api/flow/webhook`,
    urlReturn: `${baseUrl()}/api/flow/return?b=${encodeURIComponent(b.id)}`,
    timeout: String(Math.min(3600, secondsLeft)),
  };
  const data = await flowPost("/payment/create", params);
  if (!data?.url || !data?.token) throw new Error("Flow no devolvió enlace de pago.");
  return `${data.url}?token=${encodeURIComponent(String(data.token))}`;
}

export async function syncFlowPayment(token: string): Promise<Booking | null> {
  if (!flowLive() || !token || token.length > 200) return null;
  const apiKey = (process.env.FLOW_API_KEY || "").trim();
  const p = await flowGet("/payment/getStatus", { apiKey, token });
  const booking = await getBooking(String(p?.commerceOrder || ""));
  if (!booking) return null;
  const code = Number(p?.status);
  const status = code === 2 ? "approved" : code === 3 ? "rejected" : code === 4 ? "cancelled" : "pending";
  await applyPaymentResult(booking, `flow:${p.flowOrder}`, status, Number(p.amount || 0));
  const updated = await getBooking(booking.id);
  if (updated?.status === "confirmada") await onBookingConfirmed(updated);
  return updated;
}

/* ---- Mercado Pago Checkout Pro ---- */
async function mp(pathname: string, init: RequestInit = {}) {
  const res = await fetch(MP_API + pathname, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function checkoutUrl(b: Booking, gateway?: PaymentGateway): Promise<string> {
  if (!paymentsLive()) {
    if (!simulationAllowed()) throw new Error("Los pagos online no están configurados.");
    return `${baseUrl()}/pago-simulado/${b.id}`;
  }
  const useFlow = gateway === "flow" ? flowLive() : gateway === "mp" ? !mpLive() && flowLive() : flowLive();
  if (useFlow) return flowCheckoutUrl(b);
  const back = `${baseUrl()}${resultPath(b)}`;
  const pref = await mp("/checkout/preferences", {
    method: "POST",
    headers: { "X-Idempotency-Key": `pref-${b.id}-${b.expiresAt}` },
    body: JSON.stringify({
      items: [{
        id: b.treatmentId, quantity: 1, unit_price: b.deposit, currency_id: "CLP",
        title: b.kind === "arriendo" ? `Arriendo de box Magnolia Derm (${b.duration / 60} h)` : `Abono reserva: ${b.treatmentName}`,
      }],
      payer: { name: b.name, email: b.email || undefined },
      external_reference: b.id,
      back_urls: { success: back, failure: back, pending: back },
      auto_return: "approved",
      notification_url: baseUrl().startsWith("https://") ? `${baseUrl()}/api/mp/webhook` : undefined,
      expires: true,
      expiration_date_to: b.expiresAt,
      statement_descriptor: "MAGNOLIADERM",
    }),
  });
  return pref.init_point as string;
}

export async function syncPayment(paymentId: string): Promise<Booking | null> {
  if (!mpLive() || !/^\d+$/.test(paymentId)) return null;
  const p = await mp(`/v1/payments/${paymentId}`);
  const booking = await getBooking(String(p.external_reference || ""));
  if (!booking) return null;
  await applyPaymentResult(booking, String(p.id), String(p.status), Number(p.transaction_amount));
  const updated = await getBooking(booking.id);
  if (updated?.status === "confirmada") await onBookingConfirmed(updated);
  return updated;
}

export async function applyPaymentResult(b: Booking, paymentId: string, status: string, amount: number) {
  if (b.status === "confirmada" || b.status === "atendida") return;
  if (status === "approved" && amount >= b.deposit) {
    const settings = await getSettings();
    const others = (await occupiedOn(b.date)).occupied.filter(o => o.id !== b.id);
    const clash = clashes(toMin(b.start), toMin(b.end), b.professionalId, others, roomCapacity(b.room, settings), b.room);
    if (clash) { await updateBooking(b.id, { paymentId, paymentStatus: "approved_sin_hora" }); return; }
    await updateBooking(b.id, { status: "confirmada", paymentId, paymentStatus: status });
  } else {
    await updateBooking(b.id, { paymentId, paymentStatus: status });
  }
}
