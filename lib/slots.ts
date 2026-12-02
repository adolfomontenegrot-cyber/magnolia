import "server-only";
import { calendarBusyOn, type Interval } from "./agenda";
import type { RoomType } from "./catalog";
import { busyBookings, getSettings, listProfessionals, professionalsForTreatment, type Booking, type Professional, type Settings, type Treatment } from "./db";
import { addDays, nowMinutesCL, todayCL, toHHMM, toMin, weekday } from "./time";

export const ANY = "any";

type Occupied = Pick<Booking, "start" | "end" | "professionalId"> & { id?: string; room?: RoomType };

/** Capacidad simultánea del tipo de espacio: 2 Salas de Procedimientos (chairs) y 1 Pabellón de Cirugía Menor (pabellones). */
export function roomCapacity(room: RoomType, settings: Pick<Settings, "chairs" | "pabellones">): number {
  return room === "pabellon" ? Math.max(1, settings.pabellones ?? 1) : Math.max(1, settings.chairs ?? 2);
}

/** ¿Choca un horario [start, end) de un profesional en un tipo de espacio con lo ya ocupado?
 *  Choca si ese profesional ya tiene a alguien, si hay un bloqueo general del centro (sin profesional)
 *  o si ya se alcanzó la capacidad de ese tipo de espacio (Salas de Procedimientos vs. Pabellón). */
export function clashes(
  start: number,
  end: number,
  professionalId: string,
  others: Occupied[],
  capacity: number,
  room: RoomType = "sala",
): boolean {
  const overlapping = others.filter(o => start < toMin(o.end) && end > toMin(o.start));
  if (overlapping.some(o => o.professionalId === professionalId || !o.professionalId || !professionalId)) return true;
  const sameRoom = overlapping.filter(o => (o.room || "sala") === room);
  return sameRoom.length >= Math.max(1, capacity);
}

export const overlaps = (a: number, b: number, list: Interval[] = []) => list.some(i => a < toMin(i.end) && b > toMin(i.start));

export async function occupiedOn(date: string, nowIso = new Date().toISOString(), cal?: Awaited<ReturnType<typeof calendarBusyOn>>): Promise<{ occupied: Occupied[]; absent: Record<string, Interval[]> }> {
  const c = cal ?? await calendarBusyOn(date);
  return {
    occupied: [...(await busyBookings(date, nowIso)), ...c.chair.map(i => ({ start: i.start, end: i.end, professionalId: "" }))],
    absent: c.pros,
  };
}

export async function candidates(t: Treatment, professionalId: string = ANY): Promise<Professional[]> {
  const all = await professionalsForTreatment(t.id);
  return professionalId === ANY ? all : all.filter(p => p.id === professionalId);
}

export type Span = { s: number; e: number };

export async function shiftsOf(p: Professional, date: string, settings: Settings, cal?: Awaited<ReturnType<typeof calendarBusyOn>>): Promise<Span[]> {
  if (p.closedDates.includes(date) || settings.closedDates.includes(date)) return [];
  const c = cal ?? await calendarBusyOn(date);
  if (p.shiftsFromCalendar && c.shifts) {
    return (c.shifts[p.id] || []).map(i => ({ s: toMin(i.start), e: toMin(i.end) })).filter(x => x.e > x.s).sort((a, b) => a.s - b.s);
  }
  const h = p.hours[String(weekday(date))];
  return h ? [{ s: toMin(h.open), e: toMin(h.close) }] : [];
}

export async function works(p: Professional, date: string, settings: Settings): Promise<boolean> {
  return (await shiftsOf(p, date, settings)).length > 0;
}

export async function openDays(t: Treatment, professionalId: string = ANY, settings?: Settings): Promise<string[]> {
  const s = settings ?? await getSettings();
  const pros = await candidates(t, professionalId);
  const today = todayCL();
  const days: string[] = [];
  for (let i = 0; i <= s.daysAhead; i++) {
    const d = addDays(today, i);
    const cal = await calendarBusyOn(d);
    let any = false;
    for (const p of pros) {
      if ((await shiftsOf(p, d, s, cal)).length > 0) { any = true; break; }
    }
    if (any) days.push(d);
  }
  return days;
}

async function slotsFor(p: Professional, date: string, duration: number, room: RoomType, settings: Settings, nowIso: string): Promise<string[]> {
  const today = todayCL();
  if (date < today || date > addDays(today, settings.daysAhead)) return [];
  const cal = await calendarBusyOn(date);
  const mine = await shiftsOf(p, date, settings, cal);
  if (!mine.length) return [];
  const earliest = date === today ? nowMinutesCL() + settings.leadMinutes : 0;
  const { occupied, absent } = await occupiedOn(date, nowIso, cal);
  const shifts: { id: string; s: number; e: number }[] = [];
  const others = (await listProfessionals({ onlyActive: true })).filter(
    q => q.id !== p.id && (p.fillsGaps ? !q.fillsGaps : q.protectedShift),
  );
  for (const q of others) {
    for (const x of await shiftsOf(q, date, settings, cal)) shifts.push({ id: q.id, ...x });
  }
  const cap = roomCapacity(room, settings);
  const out: string[] = [];
  for (const { s: open, e: close } of mine) for (let t = open; t + duration <= close; t += settings.slotStep) {
    if (t < earliest) continue;
    if (overlaps(t, t + duration, absent[p.id])) continue;
    if (shifts.filter(x => t < x.e && t + duration > x.s && !overlaps(t, t + duration, absent[x.id])).length >= cap) continue;
    if (clashes(t, t + duration, p.id, occupied, cap, room)) continue;
    out.push(toHHMM(t));
  }
  return [...new Set(out)].sort();
}

export async function freeSlots(date: string, t: Treatment, professionalId: string = ANY, settings?: Settings): Promise<string[]> {
  const s = settings ?? await getSettings();
  const nowIso = new Date().toISOString();
  const set = new Set<string>();
  for (const p of await candidates(t, professionalId)) for (const slot of await slotsFor(p, date, t.duration, t.room, s, nowIso)) set.add(slot);
  return [...set].sort();
}

export async function pickProfessional(date: string, start: string, t: Treatment, professionalId: string = ANY, settings?: Settings): Promise<Professional | null> {
  const s = settings ?? await getSettings();
  const nowIso = new Date().toISOString();
  for (const p of await candidates(t, professionalId)) {
    if ((await slotsFor(p, date, t.duration, t.room, s, nowIso)).includes(start)) return p;
  }
  return null;
}
