// Categorías y textos compartidos entre la web pública y el panel.
export type RoomType = "sala" | "pabellon";

export const ROOM_LABEL: Record<RoomType, string> = {
  sala: "Sala de Procedimientos",
  pabellon: "Pabellón de Cirugía Menor",
};

export const ROOM_SHORT: Record<RoomType, string> = {
  sala: "Sala",
  pabellon: "Pabellón",
};

export function normalizeRoom(value: unknown, cat?: string): RoomType {
  if (value === "pabellon") return "pabellon";
  if (value === "sala") return "sala";
  return cat === "pabellon" ? "pabellon" : "sala";
}

export const CATS: Record<string, string> = {
  evaluacion: "Evaluación",
  cosmetologia: "Cosmetología y piel",
  labios: "Labios",
  armonizacion: "Armonización facial",
  toxina: "Toxina botulínica",
  nariz: "Rinomodelación",
  pabellon: "Pabellón",
  dental: "Estética dental",
};

export const STATUS_LABEL: Record<string, string> = {
  pendiente_pago: "Esperando pago",
  pendiente_permiso: "Esperando permiso",
  confirmada: "Confirmada",
  en_espera: "En sala de espera",
  atendiendose: "Atendiéndose",
  atendida: "Atendida",
  no_asiste: "No asiste",
  cancelada: "Cancelada",
  expirada: "Pago no completado",
};

/** Dirección de la foto de un profesional: incluida en la web ("/img/…") o subida desde el panel. */
export const photoUrl = (photo: string) => (photo.startsWith("/") ? photo : `/fotos/${photo}`);

export const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Agrupa días seguidos con el mismo horario: "Lun–Vie 10:00–19:00". */
export function summarizeHours(hours: Record<string, { open: string; close: string } | null>): string[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const out: string[] = [];
  let i = 0;
  while (i < order.length) {
    const h = hours[String(order[i])];
    let j = i;
    while (j + 1 < order.length && JSON.stringify(hours[String(order[j + 1])]) === JSON.stringify(h)) j++;
    if (h) {
      const a = WEEKDAYS[order[i]].slice(0, 3), b = WEEKDAYS[order[j]].slice(0, 3);
      out.push(`${i === j ? a : `${a}–${b}`} ${h.open}–${h.close}`);
    }
    i = j + 1;
  }
  return out;
}
