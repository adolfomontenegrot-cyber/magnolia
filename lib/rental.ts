import "server-only";
import { getSettings, listProfessionals, type Settings } from "./db";
import { calendarBusyOn } from "./agenda";
import { occupiedOn, overlaps, shiftsOf } from "./slots";
import { addDays, chileToDate, nowMinutesCL, todayCL, toHHMM, toMin } from "./time";

export const RENTAL_TREATMENT_ID = "arriendo-sillon";
export const RENTAL_NAME = "Arriendo de sillón";
const UNIT = 30;
const LEAD_MIN = 60;

export async function rentalEnabled(s?: Settings): Promise<boolean> {
  const cfg = s ?? await getSettings();
  return cfg.rentalPrice > 0;
}

export type RentalStart = { start: string; maxHours: number };

async function freeUnits(date: string, s: Settings, now: Date): Promise<boolean[]> {
  const today = todayCL();
  if (date < today || date > addDays(today, s.rentalDaysAhead) || s.closedDates.includes(date)) return [];
  const open = toMin(s.chairOpen), close = toMin(s.chairClose);
  const earliest = date === today ? nowMinutesCL() + LEAD_MIN : 0;
  const cal = await calendarBusyOn(date);
  const { occupied, absent } = await occupiedOn(date, now.toISOString(), cal);
  const protectedPros = (await listProfessionals({ onlyActive: true })).filter(p => p.protectedShift);
  const shifts: { id: string; s: number; e: number }[] = [];
  for (const p of protectedPros) {
    for (const x of await shiftsOf(p, date, s, cal)) shifts.push({ id: p.id, ...x });
  }
  const releaseAt = s.rentalReleaseHours > 0 ? now.getTime() + s.rentalReleaseHours * 3600_000 : Infinity;

  const free: boolean[] = [];
  for (let u = open; u + UNIT <= close; u += UNIT) {
    const end = u + UNIT;
    const taken = occupied.some(o => u < toMin(o.end) && end > toMin(o.start));
    const reserved = (releaseAt === Infinity || chileToDate(date, toHHMM(u)).getTime() > releaseAt) &&
      shifts.some(x => u < x.e && end > x.s && !overlaps(u, end, absent[x.id]));
    free.push(u >= earliest && !taken && !reserved);
  }
  return free;
}

export async function rentalFreeUnits(date: string, s?: Settings, now = new Date()): Promise<string[]> {
  const cfg = s ?? await getSettings();
  const open = toMin(cfg.chairOpen);
  return (await freeUnits(date, cfg, now)).flatMap((f, i) => f ? [toHHMM(open + i * UNIT)] : []);
}

export async function rentalStarts(date: string, s?: Settings, now = new Date()): Promise<RentalStart[]> {
  const cfg = s ?? await getSettings();
  const open = toMin(cfg.chairOpen);
  const free = await freeUnits(date, cfg, now);
  const out: RentalStart[] = [];
  for (let i = 0; i < free.length; i++) {
    let n = 0;
    while (i + n < free.length && free[i + n]) n++;
    const maxHours = Math.floor((n * UNIT) / 60);
    if (maxHours >= cfg.rentalMinHours) out.push({ start: toHHMM(open + i * UNIT), maxHours });
  }
  return out;
}

export async function rentalAvailability(s?: Settings): Promise<{ dates: string[]; free: Record<string, string[]>; open: string; close: string }> {
  const cfg = s ?? await getSettings();
  const today = todayCL(), now = new Date();
  const dates = Array.from({ length: cfg.rentalDaysAhead + 1 }, (_, i) => addDays(today, i));
  const free: Record<string, string[]> = {};
  for (const d of dates) free[d] = await rentalFreeUnits(d, cfg, now);
  return { dates, free, open: cfg.chairOpen, close: cfg.chairClose };
}

export async function rentalDays(s?: Settings): Promise<string[]> {
  const cfg = s ?? await getSettings();
  const today = todayCL(), now = new Date();
  const days: string[] = [];
  for (let i = 0; i <= cfg.rentalDaysAhead; i++) {
    const d = addDays(today, i);
    if ((await rentalStarts(d, cfg, now)).length) days.push(d);
  }
  return days;
}

export async function rentalAvailable(date: string, start: string, hours: number, s?: Settings): Promise<boolean> {
  const cfg = s ?? await getSettings();
  return (await rentalStarts(date, cfg)).some(r => r.start === start && r.maxHours >= hours);
}
