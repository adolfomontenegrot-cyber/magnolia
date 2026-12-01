import "server-only";
import { ZONES, type FormTemplate } from "./clinical-templates";
import type { FormValue } from "./records";
import { isValidDate } from "./time";

const str = (fd: FormData, k: string, max = 2000) => String(fd.get(k) || "").trim().slice(0, max);

/** Firma dibujada en pantalla: una imagen PNG chica. */
export function signature(fd: FormData, key: string): string {
  const v = String(fd.get(key) || "");
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 400_000 ? v : "";
}

/** Lee un formulario según su plantilla (solo los campos que la plantilla define). */
export function readFormData(t: FormTemplate, fd: FormData, opts: { skipProfessional?: boolean } = {}): Record<string, FormValue> {
  const data: Record<string, FormValue> = {};
for (const f of t.sections.flatMap(s => s.fields)) {
    if (opts.skipProfessional && f.type === "signature" && f.who === "profesional") continue;
  if (f.type === "yesno") {
    const v = String(fd.get(f.key) || "");
    if (v === "si" || v === "no") data[f.key] = v;
    const d = str(fd, `${f.key}__detalle`, 500);
    if (v === "si" && d) data[`${f.key}__detalle`] = d;
  } else if (f.type === "select") {
    const v = str(fd, f.key, 100);
    if (f.options.includes(v)) data[f.key] = v;
  } else if (f.type === "zones") {
    const ids = fd.getAll(f.key).map(String).filter(id => ZONES.some(z => z.id === id));
    if (ids.length) data[f.key] = ids;
  } else if (f.type === "products") {
    try {
      const rows = (JSON.parse(String(fd.get(f.key) || "[]")) as Record<string, unknown>[]).slice(0, 30).map(r => ({
        zona: String(r.zona || "").slice(0, 80), producto: String(r.producto || "").slice(0, 120), cantidad: String(r.cantidad || "").slice(0, 40),
        lote: String(r.lote || "").slice(0, 60), obs: String(r.obs || "").slice(0, 200),
      })).filter(r => r.zona || r.producto || r.cantidad || r.lote || r.obs);
      if (rows.length) data[f.key] = rows;
    } catch { /* filas mal formadas: se ignoran */ }
  } else if (f.type === "signature") {
    const sig = signature(fd, f.key);
    if (sig) data[f.key] = sig;
  } else if (f.type === "date") {
    const v = str(fd, f.key, 10);
    if (isValidDate(v)) data[f.key] = v;
  } else {
    const v = str(fd, f.key, f.type === "textarea" ? 4000 : 200);
    if (v) data[f.key] = v;
  }
}
  return data;
}
