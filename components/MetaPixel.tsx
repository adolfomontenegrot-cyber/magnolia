"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { CONSENT_EVENT } from "@/lib/consent";
import { track } from "@/lib/pixel-client";

// Páginas que no se informan a Meta: el panel, y las que llevan en la dirección el enlace privado de una reserva
// (quien tenga ese enlace ve el nombre del paciente), un pago o un reemplazo.
const PRIVATE = ["/panel", "/reemplazo", "/reservar/resultado", "/dra-berenguela/reservado", "/arriendo/resultado", "/pago-simulado"];
export const isPrivatePath = (p: string) => PRIVATE.some(x => p === x || p.startsWith(x + "/") || p.startsWith(x + "?"));

/** Registra una visita en cada cambio de página. Va una vez, en el layout principal. */
export default function MetaPixel() {
  const path = usePathname();
  useEffect(() => { if (!isPrivatePath(path)) track("PageView"); }, [path]);
  // Al aceptar las cookies se registra la página en que está la persona.
  useEffect(() => {
    const onConsent = (e: Event) => { if ((e as CustomEvent).detail === "all" && !isPrivatePath(location.pathname)) track("PageView"); };
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);
  return null;
}
