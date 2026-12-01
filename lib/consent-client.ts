"use client";
import { CONSENT_COOKIE, CONSENT_DAYS, CONSENT_EVENT, type Consent } from "./consent";

export function getConsent(): Consent | null {
  if (typeof document === "undefined") return null;
  const v = document.cookie.split("; ").find(c => c.startsWith(CONSENT_COOKIE + "="))?.split("=")[1];
  return v === "all" || v === "necessary" ? v : null;
}

/** Guarda la elección. Si se retira el permiso, borra las cookies de Meta y recarga para detener el Pixel. */
export function setConsent(v: Consent) {
  const before = getConsent();
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${v}; Max-Age=${CONSENT_DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
  if (v === "necessary" && before === "all") {
    const host = location.hostname, parent = host.split(".").slice(-2).join(".");
    for (const name of ["_fbp", "_fbc"]) for (const domain of ["", `; Domain=${host}`, `; Domain=.${parent}`])
      document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
    location.reload();
    return;
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: v }));
}
