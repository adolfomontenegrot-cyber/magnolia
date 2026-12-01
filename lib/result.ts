import "server-only";
import type { Booking } from "./db";
import { syncPayment } from "./payments";
import { clp, formatDateLong } from "./time";

export type ResultKind = "done" | "wait" | "retry" | "rebook" | "missing";

/** Revisa el pago al volver de Mercado Pago (sin esperar el aviso automático). */
export async function syncFromReturn(sp: { payment_id?: string; collection_id?: string }) {
  const pid = sp.payment_id || sp.collection_id;
  if (pid && pid !== "null") { try { await syncPayment(pid); } catch (e) { console.error(e); } }
}

/** Qué decirle al paciente según el estado de su reserva. */
export function describeResult(b: Booking | null, voice: "clinica" | "maka" | "arriendo" = "clinica"): { kind: ResultKind; title: string; text: string } {
  if (!b) return { kind: "missing", title: "No encontramos tu reserva", text: "Revisa el enlace o vuelve a reservar." };
  const expired = b.expiresAt < new Date().toISOString();
  if ((b.status === "confirmada" || b.status === "atendida") && voice === "arriendo")
    return { kind: "done", title: "¡El sillón es tuyo!", text: `Te esperamos el ${formatDateLong(b.date).toLowerCase()} de ${b.start} a ${b.end}. Recibimos tu pago de ${clp(b.price)}.` };
  if (b.status === "confirmada" || b.status === "atendida")
    return { kind: "done", title: "¡Tu hora está reservada!", text: `${voice === "maka" ? "Te espero" : "Te esperamos"} el ${formatDateLong(b.date).toLowerCase()} a las ${b.start}. ${b.deposit > 0 ? `Recibimos tu abono de ${clp(b.deposit)}.` : b.source === "rapida" ? "Esta sesión está incluida en tu plan." : ""}`.trim() };
  if (b.paymentStatus === "approved_sin_hora")
    return { kind: "wait", title: "Recibimos tu pago", text: voice === "maka" ? "Tu pago llegó después de que se liberara la hora. Te contacto hoy para darte un nuevo horario o devolver el abono." : "Tu pago llegó después de que se liberara la hora. Te contactaremos hoy para darte un nuevo horario o devolver el abono." };
  if (b.status === "pendiente_pago" && ["in_process", "pending"].includes(b.paymentStatus))
    return { kind: "wait", title: "Tu pago está en revisión", text: "Mercado Pago está procesando el pago. Apenas se apruebe, tu hora queda confirmada." };
  if (b.status === "pendiente_pago" && !expired)
    return { kind: "retry", title: b.paymentStatus === "rejected" ? "El pago no se completó" : "Falta pagar el abono", text: "Todavía te guardamos la hora unos minutos. Puedes intentar el pago otra vez." };
  if (b.status === "cancelada")
    return { kind: "rebook", title: "Esta reserva fue cancelada", text: voice === "maka" ? "Si fue un error, escríbeme o reserva una hora nueva." : "Si fue un error, escríbenos o reserva una hora nueva." };
  return { kind: "rebook", title: "La hora se liberó", text: "El pago no se completó a tiempo. Elige una nueva hora para reservar." };
}
