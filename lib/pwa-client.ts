"use client";
// Ayudas del lado del navegador para instalar la app y activar notificaciones.

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function registerSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try { return await navigator.serviceWorker.register("/sw.js"); } catch { return null; }
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export type SubscribeResult = "ok" | "denied" | "unsupported" | "needs-install" | "error";

/** Pide permiso y registra este teléfono para recibir notificaciones. */
export async function subscribePush(opts: { bookingId?: string; promos?: boolean; professionalId?: string }): Promise<SubscribeResult> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (isIOS() && !isStandalone()) return "needs-install"; // En iPhone solo funcionan con la app instalada.
  if (!pushSupported() || !key) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  try {
    const reg = (await registerSW()) && (await navigator.serviceWorker.ready);
    if (!reg) return "unsupported";
    const sub = (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
    const res = await fetch("/api/push/subscribe", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON(), bookingId: opts.bookingId, promos: !!opts.promos, professionalId: opts.professionalId }),
    });
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}
