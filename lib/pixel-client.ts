"use client";
import { getConsent } from "./consent-client";

// Pixel de Meta en el navegador. Solo se carga si hay NEXT_PUBLIC_META_PIXEL_ID y la persona aceptó las cookies.

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[][]; push: unknown; loaded: boolean; version: string };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

/** Crea la cola del Pixel y carga el script de Meta una sola vez (equivale al código oficial del Pixel). */
function pixel(): Fbq | null {
  if (!PIXEL_ID || typeof window === "undefined" || getConsent() !== "all") return null;
  if (!window.fbq) {
    const n = function (...args: unknown[]) { if (n.callMethod) n.callMethod(...args); else n.queue.push(args); } as Fbq;
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
    window.fbq = n; window._fbq = n;
    const s = document.createElement("script");
    s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
    n("init", PIXEL_ID);
  }
  return window.fbq;
}

export type PixelParams = { value?: number; currency?: string; content_ids?: string[]; content_type?: string };

/** Registra un evento. eventId debe coincidir con el que envía el servidor para que Meta no lo cuente dos veces. */
export function track(event: "PageView" | "ViewContent" | "InitiateCheckout" | "Purchase", params?: PixelParams, eventId?: string) {
  pixel()?.("track", event, params || {}, ...(eventId ? [{ eventID: eventId }] : []));
}
