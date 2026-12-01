// Datos del centro y direcciones públicas del sitio, compartidos por páginas, correos y calendario.

export const CLINIC_NAME = "Magnolia Derm";
export const CLINIC_SUBTITLE = "Centro de Estética & Bienestar";
export const CLINIC_TAGLINE = "Cada piel es un mundo diferente";
export const CLINIC_INSTAGRAM = "https://www.instagram.com/magnoliadermcl/";
export const CLINIC_ADDRESS = process.env.NEXT_PUBLIC_ADDRESS || "Medio Oriente 1050, oficina 601, Viña del Mar";
export const mapsUrl = (q = CLINIC_ADDRESS) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

export const baseUrl = () => (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

/** Página de confirmación de reserva o arriendo. */
export const resultPath = (b: { id: string; source: string }) =>
  `${b.source === "arriendo" ? "/arriendo/resultado" : "/reservar/resultado"}?b=${b.id}`;

/** WhatsApp del centro, desde NEXT_PUBLIC_WHATSAPP_LABEL ("WhatsApp: +56 9 …"); null si aún no está. */
export function clinicWhatsapp(text = ""): { label: string; href: string } | null {
  const raw = process.env.NEXT_PUBLIC_WHATSAPP_LABEL || "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 9) return null;
  const n = digits.length === 9 ? `56${digits}` : digits;
  return { label: raw.replace(/^\s*whatsapp:?\s*/i, ""), href: `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}` };
}
export const wazeUrl = (q = CLINIC_ADDRESS) => `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`;
