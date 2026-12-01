// RUT chileno: limpiar, validar el dígito verificador y mostrar con puntos y guion.

export const cleanRut = (raw: string) => raw.replace(/[^0-9kK]/g, "").toUpperCase();

export function rutValid(raw: string): boolean {
  const r = cleanRut(raw);
  if (r.length < 2) return false;
  const body = r.slice(0, -1), dv = r.slice(-1);
  if (!/^\d+$/.test(body)) return false;
  let sum = 0, mul = 2;
  for (let i = body.length - 1; i >= 0; i--) { sum += Number(body[i]) * mul; mul = mul === 7 ? 2 : mul + 1; }
  const res = 11 - (sum % 11);
  return (res === 11 ? "0" : res === 10 ? "K" : String(res)) === dv;
}

export function formatRut(raw: string): string {
  const r = cleanRut(raw);
  if (r.length < 2) return raw.trim();
  const body = r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${body}-${r.slice(-1)}`;
}

/** Últimos 8 dígitos del teléfono: sirve para reconocer al mismo paciente aunque escriba +56 o no. */
export const phoneKey = (phone: string) => phone.replace(/\D/g, "").slice(-8);

/** Mientras se escribe: "173530951" → "17.353.095-1" (máximo 9 caracteres: 8 números + dígito verificador). */
export function rutTyping(raw: string): string {
  const c = cleanRut(raw).slice(0, 9);
  return c.length < 2 ? c : formatRut(c);
}
/** Para inputs sin estado de React: ordena el RUT en el mismo campo mientras se escribe. */
export function onRutInput(e: { currentTarget: HTMLInputElement }) {
  const el = e.currentTarget, v = rutTyping(el.value);
  if (v !== el.value) el.value = v;
}
