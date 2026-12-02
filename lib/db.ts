import "server-only";
import fs from "node:fs";
import path from "node:path";
import { normalizeRoom, type RoomType } from "./catalog";
import { ensurePgSchema, pgAll, pgOne, pgRun, pgTransaction } from "./pg";

// Base de datos PostgreSQL (Railway DATABASE_URL). Todo el acceso principal pasa por este módulo.

export type Treatment = {
  id: string;
  name: string;
  cat: string;
  description: string;
  specs: string[];
  price: number;
  was: number;
  fromPrice: boolean;
  badge: string;
  duration: number;
  active: boolean;
  sort: number;
  photo: string;
  room: RoomType;
};

export type BookingStatus = "pendiente_pago" | "pendiente_permiso" | "confirmada" | "en_espera" | "atendiendose" | "atendida" | "no_asiste" | "cancelada" | "expirada";

export type Booking = {
  id: string;
  treatmentId: string;
  treatmentName: string;
  price: number;
  deposit: number;
  duration: number;
  date: string;
  start: string;
  end: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  status: BookingStatus;
  paymentId: string;
  paymentStatus: string;
  source: string;
  createdAt: string;
  expiresAt: string;
  professionalId: string;
  professionalName: string;
  kind: BookingKind;
  gcalEventId: string;
  proGcalEventId?: string;
  room: RoomType;
};

export type BookingKind = "paciente" | "arriendo";

export type DayHours = { open: string; close: string } | null;
export type Settings = {
  hours: Record<string, DayHours>;
  slotStep: number;
  deposit: number;
  holdMinutes: number;
  daysAhead: number;
  leadMinutes: number;
  closedDates: string[];
  chairs: number;
  pabellones: number;
  chairOpen: string;
  chairClose: string;
  rentalPrice: number;
  rentalMinHours: number;
  rentalReleaseHours: number;
  rentalDaysAhead: number;
};

export const DEFAULT_SETTINGS: Settings = {
  hours: {
    "0": null,
    "1": { open: "10:00", close: "19:00" },
    "2": { open: "10:00", close: "19:00" },
    "3": { open: "10:00", close: "19:00" },
    "4": { open: "10:00", close: "19:00" },
    "5": { open: "10:00", close: "19:00" },
    "6": { open: "10:00", close: "14:00" },
  },
  slotStep: 30,
  deposit: 20000,
  holdMinutes: 15,
  daysAhead: 30,
  leadMinutes: 120,
  closedDates: [],
  chairs: 2,
  pabellones: 1,
  chairOpen: "08:00",
  chairClose: "22:00",
  rentalPrice: 0,
  rentalMinHours: 1,
  rentalReleaseHours: 0,
  rentalDaysAhead: 30,
};

const SEED: Omit<Treatment, "active" | "photo">[] = [
  { id: "evaluacion", cat: "evaluacion", room: "sala", name: "Evaluación estética facial", description: "Evaluamos tu tipo de piel y objetivos para diseñar un plan personalizado con presupuesto claro.", specs: ["30 min", "Se descuenta del tratamiento"], price: 25000, was: 0, fromPrice: false, badge: "Empieza aquí", duration: 30, sort: 0 },
  { id: "limpieza-facial", cat: "cosmetologia", room: "sala", name: "Limpieza facial profunda", description: "Higienización, extracción suave, exfoliación e hidratación adaptada a las necesidades de tu piel.", specs: ["60 min", "Todo tipo de piel"], price: 45000, was: 55000, fromPrice: false, badge: "Más pedido", duration: 60, sort: 1 },
  { id: "dermapen", cat: "cosmetologia", room: "sala", name: "Dermapen · Microneedling", description: "Estimulación de colágeno con activos específicos para textura, poros, luminosidad y marcas.", specs: ["60 min", "Activos personalizados"], price: 75000, was: 90000, fromPrice: false, badge: "", duration: 60, sort: 2 },
  { id: "peeling-quimico", cat: "cosmetologia", room: "sala", name: "Peeling dermocosmético", description: "Renovación celular controlada para manchas, tono apagado y mejora de la calidad de piel.", specs: ["45 min", "Según fototipo"], price: 65000, was: 80000, fromPrice: false, badge: "", duration: 45, sort: 3 },
  { id: "hidratacion-glow", cat: "cosmetologia", room: "sala", name: "Hidratación y luminosidad", description: "Protocolo intensivo de barrera cutánea e hidratación profunda para una piel fresca y radiante.", specs: ["50 min", "Sin tiempo de recuperación"], price: 55000, was: 70000, fromPrice: false, badge: "", duration: 50, sort: 4 },
  { id: "lips-perfilado", cat: "labios", room: "sala", name: "Perfilado y volumen de labios", description: "Define el contorno y aporta volumen armónico con ácido hialurónico de alta gama.", specs: ["45 min", "1 ml", "9–12 meses"], price: 220000, was: 275000, fromPrice: false, badge: "Más pedido", duration: 45, sort: 5 },
  { id: "lips-hidra", cat: "labios", room: "sala", name: "Hidratación de labios", description: "Ácido hialurónico de baja densidad para labios suaves e hidratados sin alterar su forma.", specs: ["30 min", "1 ml", "6 meses"], price: 160000, was: 200000, fromPrice: false, badge: "", duration: 30, sort: 6 },
  { id: "rino", cat: "nariz", room: "sala", name: "Rinomodelación", description: "Armoniza el dorso y eleva la punta nasal sin cirugía mediante ácido hialurónico.", specs: ["45 min", "1 ml", "12–18 meses"], price: 250000, was: 315000, fromPrice: false, badge: "", duration: 45, sort: 7 },
  { id: "ah-ojeras", cat: "armonizacion", room: "sala", name: "Relleno de ojeras", description: "Atenúa el surco lagrimal y devuelve frescura a la mirada con técnica segura.", specs: ["45 min", "1 ml", "12 meses"], price: 240000, was: 300000, fromPrice: false, badge: "", duration: 45, sort: 8 },
  { id: "ah-menton", cat: "armonizacion", room: "sala", name: "Armonización facial con ácido hialurónico", description: "Proyección de mentón, pómulos o surcos diseñada a medida de tus proporciones.", specs: ["45 min", "1–2 ml", "12–18 meses"], price: 230000, was: 290000, fromPrice: true, badge: "", duration: 45, sort: 9 },
  { id: "botox-3", cat: "toxina", room: "sala", name: "Toxina botulínica 3 zonas", description: "Suaviza líneas de expresión en frente, entrecejo y contorno de ojos con resultado natural.", specs: ["30 min", "Efecto en 7–14 días", "4–6 meses"], price: 180000, was: 225000, fromPrice: false, badge: "", duration: 30, sort: 10 },
  { id: "pabellon-proc", cat: "pabellon", room: "pabellon", name: "Procedimiento en Pabellón de Cirugía Menor", description: "Procedimiento estético ambulatorio en nuestro pabellón equipado bajo normativa sanitaria.", specs: ["45 min", "Pabellón propio"], price: 30000, was: 0, fromPrice: false, badge: "Pabellón", duration: 45, sort: 11 },
];

export type Professional = {
  id: string;
  name: string;
  title: string;
  hours: Record<string, DayHours>;
  closedDates: string[];
  active: boolean;
  sort: number;
  photo: string;
  bio: string;
  fillsGaps: boolean;
  email: string;
  calendarId: string;
  protectedShift: boolean;
  shiftsFromCalendar: boolean;
  rut?: string;
  rnpi?: string;
};

const WEEK = (open: string, close: string, sat: string | null): Record<string, DayHours> => ({
  "0": null, "1": { open, close }, "2": { open, close }, "3": { open, close }, "4": { open, close }, "5": { open, close },
  "6": sat ? { open, close: sat } : null,
});

const dbFile = () => process.env.DATABASE_FILE || path.join(process.cwd(), "data", "magnolia.db");
/** Carpeta de fotos subidas desde el panel (usa UPLOADS_DIR o el volumen junto a DATABASE_FILE). */
export function uploadsDir() {
  const dir = process.env.UPLOADS_DIR || path.join(path.dirname(dbFile()), "uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const COSMETO_CATS = new Set(["evaluacion", "cosmetologia"]);
const DENTIST_CATS = new Set(["evaluacion", "labios", "nariz", "armonizacion", "toxina", "pabellon", "dental"]);

async function insertMagnoliaSeed() {
  for (const t of SEED) {
    await pgRun(
      `INSERT INTO treatments (id,name,cat,description,specs,price,was,from_price,badge,duration,active,sort,photo,room)
       VALUES (?,?,?,?,?,?,?,?,?,?,1,?,'',?) ON CONFLICT (id) DO NOTHING`,
      [t.id, t.name, t.cat, t.description, JSON.stringify(t.specs), t.price, t.was, t.fromPrice ? 1 : 0, t.badge, t.duration, t.sort, t.room],
    );
  }
  const pros: { id: string; name: string; title: string; bio: string; sort: number; hours: Record<string, DayHours>; cats: Set<string> }[] = [
    {
      id: "constanza",
      name: "Constanza Durán",
      title: "Cosmetóloga · Estética facial y cuidado de la piel",
      bio: "Directora de Magnolia Derm (@conidermopink). Protocolos personalizados de cosmetología clínica, cuidado de barrera cutánea y bienestar.",
      sort: 1,
      hours: WEEK("10:00", "19:00", "14:00"),
      cats: COSMETO_CATS,
    },
    {
      id: "constanza-angulo",
      name: "Dra. Constanza Angulo",
      title: "Odontóloga · Armonización orofacial e inyectables",
      bio: "Cirujano Dentista encargada de tratamientos inyectables y armonización orofacial: ácido hialurónico, labios, rinomodelación, toxina botulínica y procedimientos en pabellón.",
      sort: 2,
      hours: WEEK("10:00", "19:00", "14:00"),
      cats: DENTIST_CATS,
    },
  ];
  for (const p of pros) {
    await pgRun(
      "INSERT INTO professionals (id,name,title,bio,hours,closed_dates,active,sort,photo) VALUES (?,?,?,?,?,'[]',1,?,'') ON CONFLICT (id) DO NOTHING",
      [p.id, p.name, p.title, p.bio, JSON.stringify(p.hours), p.sort],
    );
    for (const t of SEED) {
      if (p.cats.has(t.cat)) {
        await pgRun("INSERT INTO treatment_professionals (treatment_id, professional_id) VALUES (?,?) ON CONFLICT DO NOTHING", [t.id, p.id]);
      }
    }
  }
}

async function seedAndMigrate() {
  const once = async (id: string, fn: () => Promise<void>) => {
    if (await pgOne("SELECT 1 FROM data_migrations WHERE id = ?", [id])) return;
    await fn();
    await pgRun("INSERT INTO data_migrations (id, at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING", [id, new Date().toISOString()]);
  };

  // Si el primer deploy creó los datos de ejemplo anteriores (ALBAR) y aún no hay reservas ni pacientes, se reemplaza limpiamente por Magnolia Derm.
  await once("magnolia-clean-init-v1", async () => {
    const bookings = Number((await pgOne("SELECT COUNT(*) AS n FROM bookings"))?.n ?? 0);
    const patients = Number((await pgOne("SELECT COUNT(*) AS n FROM patients"))?.n ?? 0);
    const hasLegacy = await pgOne("SELECT 1 FROM professionals WHERE id IN ('maka','yerko') LIMIT 1");
    if (bookings === 0 && patients === 0 && hasLegacy) {
      await pgRun("DELETE FROM treatment_professionals");
      await pgRun("DELETE FROM treatments");
      await pgRun("DELETE FROM professionals");
      await pgRun("DELETE FROM settings WHERE key = 'chairs'");
    }
  });

  const count = Number((await pgOne("SELECT COUNT(*) AS n FROM treatments"))?.n ?? 0);
  const profCount = Number((await pgOne("SELECT COUNT(*) AS n FROM professionals"))?.n ?? 0);
  if (count === 0 && profCount === 0) {
    await insertMagnoliaSeed();
  }

  // Actualiza nombres reales del equipo (Constanza Durán y Dra. Constanza Angulo) si ya se había sembrado el placeholder inicial.
  await once("magnolia-team-constanzas-v1", async () => {
    await pgRun("UPDATE professionals SET name = 'Constanza Durán' WHERE id = 'constanza' AND name = 'Constanza Dura'");
    await pgRun(
      `UPDATE professionals
       SET name = 'Dra. Constanza Angulo',
           title = 'Odontóloga · Armonización orofacial e inyectables',
           bio = 'Cirujano Dentista encargada de tratamientos inyectables y armonización orofacial: ácido hialurónico, labios, rinomodelación, toxina botulínica y procedimientos en pabellón.'
       WHERE id = 'odontologa' AND name LIKE 'Odontóloga%'`,
    );
  });

  // Marca tratamientos de categoría pabellon (y sus reservas existentes) en el espacio 'pabellon'.
  await once("magnolia-rooms-v1", async () => {
    await pgRun("UPDATE treatments SET room = 'pabellon' WHERE cat = 'pabellon'");
    await pgRun("UPDATE bookings SET room = 'pabellon' WHERE treatment_id IN (SELECT id FROM treatments WHERE room = 'pabellon')");
  });
}

export async function ensureDb(): Promise<void> {
  await ensurePgSchema(seedAndMigrate);
}

type Row = Record<string, unknown>;
const toTreatment = (r: Row): Treatment => ({
  id: String(r.id), name: String(r.name), cat: String(r.cat), description: String(r.description),
  specs: JSON.parse(String(r.specs || "[]")), price: Number(r.price), was: Number(r.was),
  fromPrice: !!r.from_price, badge: String(r.badge), duration: Number(r.duration), active: !!r.active, sort: Number(r.sort),
  photo: String(r.photo ?? ""),
  room: normalizeRoom(r.room, String(r.cat || "")),
});
const toBooking = (r: Row): Booking => ({
  id: String(r.id), treatmentId: String(r.treatment_id), treatmentName: String(r.treatment_name), price: Number(r.price),
  deposit: Number(r.deposit), duration: Number(r.duration), date: String(r.date), start: String(r.start), end: String(r.end),
  name: String(r.name), phone: String(r.phone), email: String(r.email), note: String(r.note), status: r.status as BookingStatus,
  paymentId: String(r.payment_id), paymentStatus: String(r.payment_status), source: String(r.source),
  createdAt: String(r.created_at), expiresAt: String(r.expires_at),
  professionalId: String(r.professional_id ?? ""), professionalName: String(r.professional_name ?? ""),
  kind: (r.kind === "arriendo" ? "arriendo" : "paciente"), gcalEventId: String(r.gcal_event_id ?? ""),
  proGcalEventId: String(r.pro_gcal_event_id ?? ""),
  room: normalizeRoom(r.room),
});

/* Tratamientos */
export async function listTreatments(opts: { onlyActive?: boolean } = {}): Promise<Treatment[]> {
  await ensureDb();
  const rows = await pgAll(`SELECT * FROM treatments ${opts.onlyActive ? "WHERE active = 1" : ""} ORDER BY sort, name`);
  return rows.map(toTreatment);
}
export async function getTreatment(id: string): Promise<Treatment | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM treatments WHERE id = ?", [id]);
  return r ? toTreatment(r) : null;
}
export async function saveTreatment(t: Treatment) {
  await ensureDb();
  const room = normalizeRoom(t.room, t.cat);
  await pgRun(
    `INSERT INTO treatments (id,name,cat,description,specs,price,was,from_price,badge,duration,active,sort,photo,room)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, cat=excluded.cat, description=excluded.description, specs=excluded.specs,
       price=excluded.price, was=excluded.was, from_price=excluded.from_price, badge=excluded.badge, duration=excluded.duration,
       active=excluded.active, sort=excluded.sort, photo=excluded.photo, room=excluded.room`,
    [t.id, t.name, t.cat, t.description, JSON.stringify(t.specs), t.price, t.was, t.fromPrice ? 1 : 0, t.badge, t.duration, t.active ? 1 : 0, t.sort, t.photo || "", room],
  );
}

/* Configuración */
export async function getSettings(): Promise<Settings> {
  await ensureDb();
  const r = await pgOne("SELECT value FROM settings WHERE key = 'main'");
  return r ? { ...DEFAULT_SETTINGS, ...JSON.parse(String(r.value)) } : DEFAULT_SETTINGS;
}
export async function saveSettings(s: Settings) {
  await ensureDb();
  await pgRun("INSERT INTO settings (key, value) VALUES ('main', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [JSON.stringify(s)]);
}

/* Reservas */
export async function listBookings(from: string, to: string): Promise<Booking[]> {
  await ensureDb();
  const rows = await pgAll("SELECT * FROM bookings WHERE date >= ? AND date <= ? ORDER BY date, start", [from, to]);
  return rows.map(toBooking);
}
export async function getBooking(id: string): Promise<Booking | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM bookings WHERE id = ?", [id]);
  return r ? toBooking(r) : null;
}
export async function busyBookings(date: string, nowIso: string): Promise<Booking[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT * FROM bookings WHERE date = ? AND (status IN ('confirmada','en_espera','atendiendose','atendida','pendiente_permiso')
     OR (status = 'pendiente_pago' AND expires_at > ?))`,
    [date, nowIso],
  );
  return rows.map(toBooking);
}
export async function insertBooking(b: Booking) {
  await ensureDb();
  await pgRun(
    `INSERT INTO bookings (id,treatment_id,treatment_name,price,deposit,duration,date,start,"end",name,phone,email,note,status,payment_id,payment_status,source,created_at,expires_at,professional_id,professional_name,kind,room)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [b.id, b.treatmentId, b.treatmentName, b.price, b.deposit, b.duration, b.date, b.start, b.end, b.name, b.phone, b.email, b.note, b.status, b.paymentId, b.paymentStatus, b.source, b.createdAt, b.expiresAt, b.professionalId, b.professionalName, b.kind, normalizeRoom(b.room)],
  );
}
export async function updateBooking(id: string, patch: Partial<Pick<Booking, "status" | "paymentId" | "paymentStatus" | "expiresAt" | "professionalId" | "professionalName" | "gcalEventId" | "proGcalEventId" | "date" | "start" | "end" | "duration" | "room">>) {
  await ensureDb();
  const map: Record<string, string> = {
    status: "status", paymentId: "payment_id", paymentStatus: "payment_status", expiresAt: "expires_at",
    professionalId: "professional_id", professionalName: "professional_name", gcalEventId: "gcal_event_id",
    proGcalEventId: "pro_gcal_event_id", date: "date", start: "start", end: '"end"', duration: "duration", room: "room",
  };
  const keys = Object.keys(patch).filter(k => k in map) as (keyof typeof patch)[];
  if (!keys.length) return;
  await pgRun(
    `UPDATE bookings SET ${keys.map(k => `${map[k]} = ?`).join(", ")} WHERE id = ?`,
    [...keys.map(k => (typeof patch[k] === "number" ? patch[k] : String(patch[k]))), id],
  );
}
export async function deleteBooking(id: string) {
  await ensureDb();
  await pgRun("DELETE FROM bookings WHERE id = ?", [id]);
}
export async function claimConfirmationNotice(id: string): Promise<boolean> {
  await ensureDb();
  const r = await pgRun("UPDATE bookings SET notified_at = ? WHERE id = ? AND notified_at = ''", [new Date().toISOString(), id]);
  return r.changes > 0;
}
export async function releaseConfirmationNotice(id: string) {
  await ensureDb();
  await pgRun("UPDATE bookings SET notified_at = '' WHERE id = ?", [id]);
}

export type Tracking = { consent?: boolean; fbp?: string; fbc?: string; ip?: string; ua?: string; url?: string };
export async function saveTracking(id: string, t: Tracking) {
  await ensureDb();
  await pgRun("UPDATE bookings SET tracking = ? WHERE id = ?", [JSON.stringify(t), id]);
}
export async function getTracking(id: string): Promise<Tracking> {
  await ensureDb();
  const r = await pgOne("SELECT tracking FROM bookings WHERE id = ?", [id]);
  try { return JSON.parse(String(r?.tracking || "{}")); } catch { return {}; }
}

/* Profesionales */
const toProfessional = (r: Row): Professional => ({
  id: String(r.id), name: String(r.name), title: String(r.title), hours: JSON.parse(String(r.hours || "{}")),
  closedDates: JSON.parse(String(r.closed_dates || "[]")), active: !!r.active, sort: Number(r.sort),
  photo: String(r.photo ?? ""), bio: String(r.bio ?? ""), fillsGaps: !!r.fills_gaps,
  email: String(r.email ?? ""), calendarId: String(r.calendar_id ?? ""), protectedShift: !!r.protected_shift,
  shiftsFromCalendar: !!r.shifts_from_calendar,
  rut: String(r.rut ?? ""),
  rnpi: String(r.rnpi ?? ""),
});
export async function listProfessionals(opts: { onlyActive?: boolean } = {}): Promise<Professional[]> {
  await ensureDb();
  const rows = await pgAll(`SELECT * FROM professionals ${opts.onlyActive ? "WHERE active = 1" : ""} ORDER BY sort, name`);
  return rows.map(toProfessional);
}
export async function getProfessional(id: string): Promise<Professional | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM professionals WHERE id = ?", [id]);
  return r ? toProfessional(r) : null;
}
export async function findProfessionalByEmail(email: string): Promise<Professional | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  await ensureDb();
  const r = await pgOne(
    "SELECT * FROM professionals WHERE active = 1 AND (lower(email) = ? OR lower(google_email) = ?) ORDER BY sort LIMIT 1",
    [clean, clean],
  );
  return r ? toProfessional(r) : null;
}
export async function setProfessionalGoogleAuth(id: string, googleEmail: string, encryptedRefreshToken: string) {
  await ensureDb();
  await pgRun("UPDATE professionals SET google_email = ?, google_refresh_token = ? WHERE id = ?", [googleEmail.trim().toLowerCase(), encryptedRefreshToken, id]);
}
export async function getProfessionalGoogleAuth(id: string): Promise<{ email: string; refreshToken: string } | null> {
  await ensureDb();
  const r = await pgOne<{ google_email?: string; google_refresh_token?: string }>("SELECT google_email, google_refresh_token FROM professionals WHERE id = ?", [id]);
  if (!r || (!r.google_email && !r.google_refresh_token)) return null;
  return { email: String(r.google_email || ""), refreshToken: String(r.google_refresh_token || "") };
}
export async function clearProfessionalGoogleAuth(id: string) {
  await ensureDb();
  await pgRun("UPDATE professionals SET google_email = '', google_refresh_token = '' WHERE id = ?", [id]);
}
export async function saveProfessional(p: Professional) {
  await ensureDb();
  await pgRun(
    `INSERT INTO professionals (id,name,title,hours,closed_dates,active,sort,photo,bio,fills_gaps,email,calendar_id,protected_shift,shifts_from_calendar) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, title=excluded.title, hours=excluded.hours, closed_dates=excluded.closed_dates,
       active=excluded.active, sort=excluded.sort, photo=excluded.photo, bio=excluded.bio, fills_gaps=excluded.fills_gaps,
       email=excluded.email, calendar_id=excluded.calendar_id, protected_shift=excluded.protected_shift, shifts_from_calendar=excluded.shifts_from_calendar`,
    [p.id, p.name, p.title, JSON.stringify(p.hours), JSON.stringify(p.closedDates), p.active ? 1 : 0, p.sort, p.photo, p.bio, p.fillsGaps ? 1 : 0, p.email, p.calendarId, p.protectedShift ? 1 : 0, p.shiftsFromCalendar ? 1 : 0],
  );
}
export async function professionalsForTreatment(treatmentId: string): Promise<Professional[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT p.* FROM professionals p JOIN treatment_professionals tp ON tp.professional_id = p.id
     WHERE tp.treatment_id = ? AND p.active = 1 ORDER BY p.sort, p.name`,
    [treatmentId],
  );
  return rows.map(toProfessional);
}
export async function treatmentIdsForProfessional(professionalId: string): Promise<string[]> {
  await ensureDb();
  return (await pgAll("SELECT treatment_id FROM treatment_professionals WHERE professional_id = ?", [professionalId])).map(r => String(r.treatment_id));
}
export async function setProfessionalTreatments(professionalId: string, treatmentIds: string[]) {
  await ensureDb();
  await pgTransaction(async () => {
    await pgRun("DELETE FROM treatment_professionals WHERE professional_id = ?", [professionalId]);
    for (const t of treatmentIds) {
      await pgRun("INSERT INTO treatment_professionals (treatment_id, professional_id) VALUES (?,?) ON CONFLICT DO NOTHING", [t, professionalId]);
    }
  });
}

/* Notificaciones */
export type PushSub = { endpoint: string; p256dh: string; auth: string; promos: boolean };

export async function savePushSubscription(s: PushSub, bookingId?: string, professionalId?: string) {
  await ensureDb();
  await pgRun(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, promos, created_at, professional_id) VALUES (?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, promos=GREATEST(push_subscriptions.promos, excluded.promos),
       professional_id=CASE WHEN excluded.professional_id <> '' THEN excluded.professional_id ELSE push_subscriptions.professional_id END`,
    [s.endpoint, s.p256dh, s.auth, s.promos ? 1 : 0, new Date().toISOString(), professionalId || ""],
  );
  if (bookingId) await pgRun("INSERT INTO booking_push (booking_id, endpoint) VALUES (?,?) ON CONFLICT DO NOTHING", [bookingId, s.endpoint]);
}
export async function deletePushSubscription(endpoint: string) {
  await ensureDb();
  await pgRun("DELETE FROM push_subscriptions WHERE endpoint = ?", [endpoint]);
  await pgRun("DELETE FROM booking_push WHERE endpoint = ?", [endpoint]);
}
export async function listPushSubscriptions(opts: { promosOnly?: boolean } = {}): Promise<PushSub[]> {
  await ensureDb();
  const rows = await pgAll(`SELECT * FROM push_subscriptions ${opts.promosOnly ? "WHERE promos = 1" : ""}`);
  return rows.map(r => ({ endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth), promos: !!r.promos }));
}
export async function subscriptionsForBooking(bookingId: string): Promise<PushSub[]> {
  await ensureDb();
  const rows = await pgAll("SELECT s.* FROM push_subscriptions s JOIN booking_push b ON b.endpoint = s.endpoint WHERE b.booking_id = ?", [bookingId]);
  return rows.map(r => ({ endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth), promos: !!r.promos }));
}
export async function subscriptionsForProfessional(professionalId: string): Promise<PushSub[]> {
  await ensureDb();
  const rows = await pgAll("SELECT * FROM push_subscriptions WHERE professional_id = ?", [professionalId]);
  return rows.map(r => ({ endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth), promos: !!r.promos }));
}

export async function bookingsToRemind(date: string): Promise<Booking[]> {
  await ensureDb();
  const rows = await pgAll("SELECT * FROM bookings WHERE date = ? AND status = 'confirmada' AND kind = 'paciente' AND reminded_at = ''", [date]);
  return rows.map(toBooking);
}
export async function markReminded(id: string) {
  await ensureDb();
  await pgRun("UPDATE bookings SET reminded_at = ? WHERE id = ?", [new Date().toISOString(), id]);
}

export async function claimGcalEvent(id: string): Promise<boolean> {
  await ensureDb();
  return (await pgRun("UPDATE bookings SET gcal_event_id = 'creando' WHERE id = ? AND gcal_event_id = ''", [id])).changes > 0;
}

/* Calendarios de Google */
export type CalendarBusy = { source: string; start: string; end: string; title: string };
export async function replaceCalendarBusy(sources: string[], rows: CalendarBusy[]) {
  await ensureDb();
  await pgTransaction(async () => {
    for (const s of sources) await pgRun("DELETE FROM calendar_busy WHERE source = ?", [s]);
    for (const r of rows) await pgRun('INSERT INTO calendar_busy (source, start, "end", title) VALUES (?,?,?,?)', [r.source, r.start, r.end, r.title]);
  });
}
export async function calendarBusyBetween(fromIso: string, toIso: string): Promise<CalendarBusy[]> {
  await ensureDb();
  return (await pgAll('SELECT * FROM calendar_busy WHERE start < ? AND "end" > ?', [toIso, fromIso]))
    .map(r => ({ source: String(r.source), start: String(r.start), end: String(r.end), title: String(r.title) }));
}
export async function getMeta(key: string): Promise<string> {
  await ensureDb();
  const r = await pgOne("SELECT value FROM settings WHERE key = ?", [`meta:${key}`]);
  return r ? String(r.value) : "";
}
export async function setMeta(key: string, value: string) {
  await ensureDb();
  await pgRun("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [`meta:${key}`, value]);
}
export async function upcomingConfirmed(fromDate: string): Promise<Booking[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM bookings WHERE date >= ? AND status IN ('confirmada','en_espera','atendiendose') ORDER BY date, start", [fromDate])).map(toBooking);
}

/** Citas de pacientes marcadas como 'no_asiste' o 'cancelada' desde sinceDate sin una cita activa posterior. */
export async function missedBookingsForFollowUp(sinceDate: string): Promise<(Booking & { patientId: string })[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT b.* FROM bookings b
     WHERE b.kind = 'paciente'
       AND b.date >= ?
       AND b.status IN ('no_asiste', 'cancelada')
       AND NOT EXISTS (
         SELECT 1 FROM bookings b2
         WHERE b2.kind = 'paciente'
           AND b2.status IN ('confirmada', 'en_espera', 'atendiendose', 'atendida')
           AND b2.date > b.date
           AND (
             (b.patient_id <> '' AND b2.patient_id = b.patient_id)
             OR (b.phone <> '' AND b2.phone = b.phone)
             OR (b.email <> '' AND LOWER(b2.email) = LOWER(b.email))
           )
       )
     ORDER BY b.date DESC, b.start DESC
     LIMIT 60`,
    [sinceDate],
  );
  return rows.map(r => ({ ...toBooking(r), patientId: String(r.patient_id || "") }));
}

export type ReplacementStatus = "abierta" | "tomada" | "sin_reemplazo" | "cerrada";
export type Replacement = { id: string; bookingId: string; fromProfessionalId: string; status: ReplacementStatus; takenBy: string; createdAt: string; resolvedAt: string };
export type ReplacementOffer = { token: string; replacementId: string; professionalId: string; answer: "" | "si" | "no"; answeredAt: string };
const toReplacement = (r: Row): Replacement => ({
  id: String(r.id), bookingId: String(r.booking_id), fromProfessionalId: String(r.from_professional_id), status: r.status as ReplacementStatus,
  takenBy: String(r.taken_by), createdAt: String(r.created_at), resolvedAt: String(r.resolved_at),
});
const toOffer = (r: Row): ReplacementOffer => ({
  token: String(r.token), replacementId: String(r.replacement_id), professionalId: String(r.professional_id),
  answer: String(r.answer) as ReplacementOffer["answer"], answeredAt: String(r.answered_at),
});
export async function openReplacementFor(bookingId: string): Promise<Replacement | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM replacements WHERE booking_id = ? AND status IN ('abierta','sin_reemplazo') ORDER BY created_at DESC LIMIT 1", [bookingId]);
  return r ? toReplacement(r) : null;
}
export async function getReplacement(id: string): Promise<Replacement | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM replacements WHERE id = ?", [id]);
  return r ? toReplacement(r) : null;
}
export async function listReplacements(opts: { pendingOnly?: boolean } = {}): Promise<Replacement[]> {
  await ensureDb();
  const rows = await pgAll(`SELECT * FROM replacements ${opts.pendingOnly ? "WHERE status IN ('abierta','sin_reemplazo')" : ""} ORDER BY created_at DESC LIMIT 50`);
  return rows.map(toReplacement);
}
export async function insertReplacement(r: Replacement, offers: ReplacementOffer[]) {
  await ensureDb();
  await pgTransaction(async () => {
    await pgRun(
      "INSERT INTO replacements (id, booking_id, from_professional_id, status, taken_by, created_at, resolved_at) VALUES (?,?,?,?,?,?,?)",
      [r.id, r.bookingId, r.fromProfessionalId, r.status, r.takenBy, r.createdAt, r.resolvedAt],
    );
    for (const o of offers) {
      await pgRun("INSERT INTO replacement_offers (token, replacement_id, professional_id) VALUES (?,?,?)", [o.token, o.replacementId, o.professionalId]);
    }
  });
}
export async function updateReplacement(id: string, patch: Partial<Pick<Replacement, "status" | "takenBy" | "resolvedAt">>) {
  const r = await getReplacement(id);
  if (!r) return;
  const n = { ...r, ...patch };
  await pgRun("UPDATE replacements SET status = ?, taken_by = ?, resolved_at = ? WHERE id = ?", [n.status, n.takenBy, n.resolvedAt, id]);
}
export async function takeReplacement(id: string, professionalId: string): Promise<boolean> {
  await ensureDb();
  return (await pgRun(
    "UPDATE replacements SET status = 'tomada', taken_by = ?, resolved_at = ? WHERE id = ? AND status IN ('abierta','sin_reemplazo')",
    [professionalId, new Date().toISOString(), id],
  )).changes > 0;
}
export async function getOffer(token: string): Promise<ReplacementOffer | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM replacement_offers WHERE token = ?", [token]);
  return r ? toOffer(r) : null;
}
export async function offersFor(replacementId: string): Promise<ReplacementOffer[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM replacement_offers WHERE replacement_id = ?", [replacementId])).map(toOffer);
}
export async function answerOffer(token: string, answer: "si" | "no") {
  await ensureDb();
  await pgRun("UPDATE replacement_offers SET answer = ?, answered_at = ? WHERE token = ?", [answer, new Date().toISOString(), token]);
}

/* Bloqueos de horario */
export type TimeBlock = { id: string; professionalId: string; date: string; start: string; end: string; note: string; createdBy: string; gcalEventId?: string };
const toBlock = (r: Row): TimeBlock => ({
  id: String(r.id), professionalId: String(r.professional_id), date: String(r.date), start: String(r.start), end: String(r.end),
  note: String(r.note), createdBy: String(r.created_by), gcalEventId: String(r.gcal_event_id ?? ""),
});
export async function blocksOn(date: string): Promise<TimeBlock[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM time_blocks WHERE date = ? ORDER BY start", [date])).map(toBlock);
}
export async function blocksFrom(professionalId: string, fromDate: string): Promise<TimeBlock[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM time_blocks WHERE professional_id = ? AND date >= ? ORDER BY date, start", [professionalId, fromDate])).map(toBlock);
}
export async function getBlock(id: string): Promise<TimeBlock | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM time_blocks WHERE id = ?", [id]);
  return r ? toBlock(r) : null;
}
export async function insertBlock(b: TimeBlock) {
  await ensureDb();
  await pgRun(
    'INSERT INTO time_blocks (id,professional_id,date,start,"end",note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
    [b.id, b.professionalId, b.date, b.start, b.end, b.note, b.createdBy, new Date().toISOString()],
  );
}
export async function setBlockEvent(id: string, eventId: string) {
  await ensureDb();
  await pgRun("UPDATE time_blocks SET gcal_event_id = ? WHERE id = ?", [eventId, id]);
}
export async function deleteBlock(id: string) {
  await ensureDb();
  await pgRun("DELETE FROM time_blocks WHERE id = ?", [id]);
}

/* Códigos de descuento (cupones) */
export type Coupon = {
  code: string;
  percent: number;
  active: boolean;
  maxUses: number;
  uses: number;
  note: string;
  createdAt: string;
};
const toCoupon = (r: Row): Coupon => ({
  code: String(r.code),
  percent: Number(r.percent),
  active: !!r.active,
  maxUses: Number(r.max_uses ?? 0),
  uses: Number(r.uses ?? 0),
  note: String(r.note ?? ""),
  createdAt: String(r.created_at ?? ""),
});
export async function listCoupons(): Promise<Coupon[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM coupons ORDER BY active DESC, created_at DESC")).map(toCoupon);
}
export async function getCoupon(rawCode: string): Promise<Coupon | null> {
  await ensureDb();
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;
  const r = await pgOne("SELECT * FROM coupons WHERE code = ?", [code]);
  return r ? toCoupon(r) : null;
}
export async function saveCoupon(c: { code: string; percent: number; active: boolean; maxUses: number; note: string }) {
  await ensureDb();
  const code = c.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
  if (!code) return;
  const pct = Math.max(1, Math.min(100, Math.round(c.percent)));
  const maxUses = Math.max(0, Math.round(c.maxUses || 0));
  await pgRun(
    `INSERT INTO coupons (code, percent, active, max_uses, uses, note, created_at) VALUES (?,?,?,?,0,?,?)
     ON CONFLICT (code) DO UPDATE SET percent = excluded.percent, active = excluded.active, max_uses = excluded.max_uses, note = excluded.note`,
    [code, pct, c.active ? 1 : 0, maxUses, c.note.trim().slice(0, 120), new Date().toISOString()],
  );
}
export async function deleteCoupon(rawCode: string) {
  await ensureDb();
  await pgRun("DELETE FROM coupons WHERE code = ?", [rawCode.trim().toUpperCase()]);
}
export async function incrementCouponUses(rawCode: string) {
  await ensureDb();
  await pgRun("UPDATE coupons SET uses = uses + 1 WHERE code = ?", [rawCode.trim().toUpperCase()]);
}

/* Solicitudes de permiso para usar un turno protegido */
export type ShiftRequestStatus = "pendiente" | "aprobada" | "rechazada";
export type ShiftRequest = {
  token: string;
  bookingId: string;
  ownerId: string;
  ownerName: string;
  requesterName: string;
  status: ShiftRequestStatus;
  createdAt: string;
  answeredAt: string;
};
const toShiftRequest = (r: Row): ShiftRequest => ({
  token: String(r.token),
  bookingId: String(r.booking_id),
  ownerId: String(r.owner_id),
  ownerName: String(r.owner_name),
  requesterName: String(r.requester_name),
  status: String(r.status || "pendiente") as ShiftRequestStatus,
  createdAt: String(r.created_at || ""),
  answeredAt: String(r.answered_at || ""),
});
export async function insertShiftRequest(r: Omit<ShiftRequest, "status" | "createdAt" | "answeredAt">) {
  await ensureDb();
  await pgRun(
    "INSERT INTO shift_requests (token, booking_id, owner_id, owner_name, requester_name, status, created_at) VALUES (?,?,?,?,?,'pendiente',?)",
    [r.token, r.bookingId, r.ownerId, r.ownerName, r.requesterName, new Date().toISOString()],
  );
}
export async function getShiftRequest(token: string): Promise<ShiftRequest | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM shift_requests WHERE token = ?", [token]);
  return r ? toShiftRequest(r) : null;
}
export async function answerShiftRequest(token: string, status: "aprobada" | "rechazada"): Promise<boolean> {
  await ensureDb();
  return (await pgRun(
    "UPDATE shift_requests SET status = ?, answered_at = ? WHERE token = ? AND status = 'pendiente'",
    [status, new Date().toISOString(), token],
  )).changes > 0;
}

/** Ejecuta fn de forma atómica dentro de una transacción PostgreSQL. */
export async function transaction<T>(fn: () => Promise<T>): Promise<T> {
  await ensureDb();
  return pgTransaction(fn);
}
