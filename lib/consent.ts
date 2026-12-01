// Consentimiento de cookies. "all": acepta las de medición publicitaria (Meta). "necessary": solo las imprescindibles.
export const CONSENT_COOKIE = "magnolia_consent";
export const CONSENT_DAYS = 180; // pasado este plazo se vuelve a preguntar
export type Consent = "all" | "necessary";
export const CONSENT_EVENT = "magnolia-consent"; // se emite al elegir
export const CONSENT_OPEN_EVENT = "magnolia-consent-open"; // abre el aviso de nuevo (pie de página)
