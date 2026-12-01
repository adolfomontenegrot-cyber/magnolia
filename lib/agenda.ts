import "server-only";
import { baseUrl } from "./clinic";

/** Bloqueo del sillón completo (en time_blocks se guarda con este id en vez de un profesional). */
export const CHAIR_BLOCK = "sillon";
import {
  blocksFrom, blocksOn, deleteBlock, setBlockEvent, type TimeBlock,
  calendarBusyBetween, claimGcalEvent, getBooking, getMeta, getSettings, listProfessionals, replaceCalendarBusy, setMeta, updateBooking,
  type Booking, type CalendarBusy, type Professional,
} from "./db";
import { chairCalendarId, deleteEvent, freeBusy, gcalReady, insertEvent, listEvents, shiftsCalendarId, updateEvent, type EventInput } from "./gcal";
import { googleOAuthReady, listProCalendarBusy, removeProCalendarEvent, syncProCalendarEvent } from "./google-oauth";
import { addDays, chileParts, chileToDate, clp, toHHMM, todayCL } from "./time";

// Sincronización con Google Calendar.
// - "Sillón ALBAR": lo que se anote ahí (arriendos, bloqueos) ocupa el sillón para todos. La web escribe ahí cada reserva.
// - Calendario de cada profesional (OAuth Gmail o calendarId compartido): lo que anote ahí lo bloquea solo a él (ausencias).
// - "Turnos ALBAR": cada evento es un turno ("Maka", "Adolfo"). Para cambiar una semana se arrastra el evento en Google.

const STALE_MS = 60_000;
const g = globalThis as unknown as { __albarCalSync?: { at: number; running?: Promise<void> } };
const state = (g.__albarCalSync ||= { at: 0 });

/** Trae de Google lo ocupado (si pasó más de un minuto desde la última vez). Si Google falla, se usa la última copia. */
export async function refreshCalendars(force = false): Promise<void> {
  if (!gcalReady() && !googleOAuthReady()) return;
  if (state.running) return state.running;
  if (!force && Date.now() - state.at < STALE_MS) return;
  state.running = (async () => {
    const s = await getSettings();
    const from = chileToDate(addDays(todayCL(), -1), "00:00");
    const to = chileToDate(addDays(todayCL(), Math.max(s.daysAhead, s.rentalDaysAhead) + 2), "00:00");
    const sourceSet = new Set<string>();
    const rows: CalendarBusy[] = [];
    const activePros = await listProfessionals({ onlyActive: true });

    if (gcalReady()) {
      const chair = chairCalendarId();
      if (chair) {
        try {
          const seenBlocks = new Set<string>();
          for (const e of await listEvents(chair, from, to)) {
            if (e.bookingId.startsWith("block:")) seenBlocks.add(e.bookingId.slice(6));
            else if (!e.bookingId) rows.push({ source: "sillon", start: e.start.toISOString(), end: e.end.toISOString(), title: e.title });
          }
          const firstDay = addDays(todayCL(), -1), lastDay = addDays(todayCL(), Math.max(s.daysAhead, s.rentalDaysAhead) + 1);
          for (const b of await blocksFrom(CHAIR_BLOCK, firstDay)) if (b.gcalEventId && b.date <= lastDay && !seenBlocks.has(b.id)) await deleteBlock(b.id);
          sourceSet.add("sillon");
        } catch (e) { console.error("Google Calendar (sillón)", (e as Error).message); }
      }
      const shiftsCal = shiftsCalendarId();
      if (shiftsCal) {
        try {
          for (const e of await listEvents(shiftsCal, from, to, { includeFree: true })) if (!e.allDay)
            rows.push({ source: "turnos", start: e.start.toISOString(), end: e.end.toISOString(), title: e.title });
          sourceSet.add("turnos");
          await setMeta("turnosOk", new Date().toISOString());
        } catch (e) { console.error("Google Calendar (turnos)", (e as Error).message); }
      }
      const pros = activePros
        .map(p => ({ p, ids: p.calendarId.split(",").map(x => x.trim()).filter(Boolean) }))
        .filter(x => x.ids.length > 0);
      if (pros.length) {
        try {
          const allIds = [...new Set(pros.flatMap(x => x.ids))];
          const busy = await freeBusy(allIds, from, to);
          for (const { p, ids } of pros) {
            let ok = false;
            for (const cid of ids) {
              const list = busy[cid];
              if (!list) continue;
              ok = true;
              for (const b of list) rows.push({ source: p.id, start: b.start.toISOString(), end: b.end.toISOString(), title: "" });
            }
            if (ok) sourceSet.add(p.id);
          }
        } catch (e) { console.error("Google Calendar (profesionales)", (e as Error).message); }
      }
    }

    // Lectura automática de eventos ocupados desde el Google Calendar personal (Gmail OAuth) de cada profesional
    if (googleOAuthReady()) {
      await Promise.all(activePros.map(async p => {
        const list = await listProCalendarBusy(p.id, from, to);
        if (list === null) return;
        sourceSet.add(p.id);
        for (const ev of list) {
          rows.push({ source: p.id, start: ev.start.toISOString(), end: ev.end.toISOString(), title: ev.title });
        }
      }));
    }

    if (sourceSet.size) await replaceCalendarBusy([...sourceSet], rows);
    state.at = Date.now();
  })().finally(() => { state.running = undefined; });
  return state.running;
}

export type Interval = { start: string; end: string; title?: string };

export const shiftsActive = async () => gcalReady() && !!shiftsCalendarId() && !!(await getMeta("turnosOk"));

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const TITLES = new Set(["dr", "dra", "doctor", "doctora", "turno", "de", "la", "el"]);
export function shiftOwner(title: string, pros: Professional[]): Professional | null {
  const words = new Set(norm(title).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !TITLES.has(w)));
  return pros.find(p => words.has(norm(p.id)) || norm(p.name).split(/[^a-z0-9]+/).some(w => w.length >= 3 && !TITLES.has(w) && words.has(w))) || null;
}

export async function calendarBusyOn(date: string): Promise<{ chair: Interval[]; pros: Record<string, Interval[]>; shifts: Record<string, Interval[]> | null }> {
  const from = chileToDate(date, "00:00"), to = chileToDate(addDays(date, 1), "00:00");
  const useShifts = await shiftsActive();
  const team = useShifts ? await listProfessionals() : [];
  const out = { chair: [] as Interval[], pros: {} as Record<string, Interval[]>, shifts: useShifts ? {} as Record<string, Interval[]> : null };
  for (const r of await calendarBusyBetween(from.toISOString(), to.toISOString())) {
    const s = chileParts(new Date(r.start)), e = chileParts(new Date(r.end));
    const a = s.date < date ? 0 : s.min, b = e.date > date ? 1440 : e.min;
    if (b <= a) continue;
    const iv = { start: toHHMM(a), end: toHHMM(b), title: r.title };
    if (r.source === "sillon") out.chair.push(iv);
    else if (r.source === "turnos") {
      const who = out.shifts && shiftOwner(r.title, team);
      if (who) (out.shifts![who.id] ||= []).push(iv);
    } else (out.pros[r.source] ||= []).push(iv);
  }
  for (const b of await blocksOn(date)) {
    const iv = { start: b.start, end: b.end, title: b.note ? `Bloqueado: ${b.note}` : "Bloqueado" };
    if (b.professionalId === CHAIR_BLOCK) out.chair.push(iv);
    else (out.pros[b.professionalId] ||= []).push(iv);
  }
  return out;
}

const shortName = (n: string) => {
  const parts = n.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

function eventFor(b: Booking): EventInput {
  const start = chileToDate(b.date, b.start), end = chileToDate(b.date, b.end);
  const panel = `${baseUrl()}/panel?d=${b.date}`;
  if (b.kind === "arriendo") {
    return {
      title: `Arriendo · ${b.name}`, start, end, bookingId: b.id, colorId: "5",
      description: [`Arriendo del sillón pagado online (${clp(b.price)}).`, `Teléfono: ${b.phone}`, `Correo: ${b.email}`, b.note && `Nota: ${b.note}`, `Panel: ${panel}`].filter(Boolean).join("\n"),
    };
  }
  return {
    title: `${b.treatmentName} · ${shortName(b.name)}${b.professionalName ? ` · ${b.professionalName}` : ""}`, start, end, bookingId: b.id,
    description: [`Reserva de la web.`, `Profesional: ${b.professionalName || "por asignar"}`, `Detalles en el panel: ${panel}`].join("\n"),
  };
}

export async function syncBookingEvent(id: string): Promise<void> {
  const b = await getBooking(id);
  if (!b) return;
  // 1. Calendario personal de Google del profesional (si entró con su Gmail).
  await syncProCalendarEvent(b);
  // 2. Calendario compartido "Sillón ALBAR" (si está configurado con cuenta de servicio).
  const calendar = chairCalendarId();
  if (!gcalReady() || !calendar) return;
  const wanted = b.status === "confirmada" || b.status === "en_espera" || b.status === "atendiendose" || b.status === "atendida";
  try {
    if (wanted && !b.gcalEventId) {
      if (!(await claimGcalEvent(b.id))) return;
      try { await updateBooking(b.id, { gcalEventId: await insertEvent(calendar, eventFor(b)) }); }
      catch (e) { await updateBooking(b.id, { gcalEventId: "" }); throw e; }
    } else if (wanted && b.gcalEventId !== "creando") {
      if (await updateEvent(calendar, b.gcalEventId, eventFor(b)) === "missing") {
        await updateBooking(b.id, { gcalEventId: "" });
        await syncBookingEvent(b.id);
      }
    } else if (!wanted && b.gcalEventId && b.gcalEventId !== "creando") {
      await deleteEvent(calendar, b.gcalEventId);
      await updateBooking(b.id, { gcalEventId: "" });
    }
  } catch (e) {
    console.error("Google Calendar (reserva)", b.id, (e as Error).message);
  }
}

export async function removeBookingEvent(b: Booking): Promise<void> {
  if (b.professionalId && b.proGcalEventId) await removeProCalendarEvent(b.professionalId, b.proGcalEventId);
  const calendar = chairCalendarId();
  if (!gcalReady() || !calendar || !b.gcalEventId || b.gcalEventId === "creando") return;
  try { await deleteEvent(calendar, b.gcalEventId); } catch (e) { console.error("Google Calendar (borrar)", b.id, (e as Error).message); }
}

export async function pushChairBlock(b: TimeBlock) {
  const chair = chairCalendarId();
  if (!gcalReady() || !chair || b.professionalId !== CHAIR_BLOCK) return;
  try {
    const id = await insertEvent(chair, {
      title: `Sillón ocupado${b.note ? ` · ${b.note}` : ""}`,
      description: `Bloqueado desde el panel de Magnolia Derm por ${b.createdBy}. Si borras este evento, el horario se libera también en la web.`,
      start: chileToDate(b.date, b.start), end: chileToDate(b.date, b.end === "23:59" ? "23:59" : b.end), bookingId: `block:${b.id}`, colorId: "8",
    });
    await setBlockEvent(b.id, id);
  } catch (e) { console.error("Google Calendar (bloqueo sillón)", (e as Error).message); }
}

export async function removeChairBlockEvent(b: TimeBlock) {
  const chair = chairCalendarId();
  if (!gcalReady() || !chair || !b.gcalEventId) return;
  try { await deleteEvent(chair, b.gcalEventId); } catch (e) { console.error("Google Calendar (quitar bloqueo)", (e as Error).message); }
}
