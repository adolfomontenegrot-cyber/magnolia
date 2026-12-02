import "server-only";
import crypto from "node:crypto";
import { normalizeRoom } from "./catalog";
import { ensureDb, professionalsForTreatment, type Booking } from "./db";
import { pgAll, pgOne, pgRun, pgTransaction } from "./pg";
import type { FormTemplate } from "./clinical-templates";
import { cleanRut, formatRut, phoneKey } from "./rut";
import { addDays, todayCL } from "./time";

// Fichas de pacientes, pagos (ventas), presupuestos, planes de sesiones y notas clínicas.
// Las notas clínicas no se borran ni se editan: una corrección es una nota nueva (ley 20.584).

type Row = Record<string, unknown>;
const S = (v: unknown) => String(v ?? "");
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
async function nextNumber(table: string, col: string): Promise<number> {
  await ensureDb();
  const r = await pgOne(`SELECT COALESCE(MAX(${col}), 0) + 1 AS n FROM ${table}`);
  return Number(r?.n ?? 1);
}

/* Pacientes */
export type Patient = {
  id: string; ficha: number; rut: string; firstName: string; lastName1: string; lastName2: string;
  phone: string; email: string; birthdate: string; note: string; createdAt: string;
  gender: string; address: string; comuna: string; prevision: string; emergency: string; quickNote: string;
};
const toPatient = (r: Row): Patient => ({
  id: S(r.id), ficha: Number(r.ficha), rut: S(r.rut), firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2),
  phone: S(r.phone), email: S(r.email), birthdate: S(r.birthdate), note: S(r.note), createdAt: S(r.created_at),
  gender: S(r.gender), address: S(r.address), comuna: S(r.comuna), prevision: S(r.prevision), emergency: S(r.emergency), quickNote: S(r.quick_note),
});
export const fullName = (p: Pick<Patient, "firstName" | "lastName1" | "lastName2">) => [p.firstName, p.lastName1, p.lastName2].filter(Boolean).join(" ");

export type PatientInput = Omit<Patient, "id" | "ficha" | "createdAt" | "quickNote" | "gender" | "address" | "comuna" | "prevision" | "emergency"> & Partial<Pick<Patient, "gender" | "address" | "comuna" | "prevision" | "emergency">>;
export async function createPatient(input: PatientInput): Promise<Patient> {
  await ensureDb();
  const p: Patient = {
    gender: "", address: "", comuna: "", prevision: "", emergency: "", ...input,
    quickNote: "", rut: input.rut ? formatRut(input.rut) : "", id: uid(),
    ficha: await nextNumber("patients", "ficha"), createdAt: now(),
  };
  await pgRun(
    `INSERT INTO patients (id,ficha,rut,first_name,last_name1,last_name2,phone,phone_key,email,birthdate,note,created_at,gender,address,comuna,prevision,emergency)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [p.id, p.ficha, p.rut, p.firstName, p.lastName1, p.lastName2, p.phone, phoneKey(p.phone), p.email, p.birthdate, p.note, p.createdAt, p.gender, p.address, p.comuna, p.prevision, p.emergency],
  );
  return p;
}
export async function updatePatient(id: string, input: PatientInput) {
  await ensureDb();
  const old = await getPatient(id);
  const x = { gender: old?.gender || "", address: old?.address || "", comuna: old?.comuna || "", prevision: old?.prevision || "", emergency: old?.emergency || "", ...input };
  await pgRun(
    `UPDATE patients SET rut=?, first_name=?, last_name1=?, last_name2=?, phone=?, phone_key=?, email=?, birthdate=?, note=?, gender=?, address=?, comuna=?, prevision=?, emergency=? WHERE id=?`,
    [x.rut ? formatRut(x.rut) : "", x.firstName, x.lastName1, x.lastName2, x.phone, phoneKey(x.phone), x.email, x.birthdate, x.note, x.gender, x.address, x.comuna, x.prevision, x.emergency, id],
  );
}
export async function setQuickNote(id: string, text: string) {
  await ensureDb();
  await pgRun("UPDATE patients SET quick_note = ? WHERE id = ?", [text, id]);
}
export async function getPatient(id: string): Promise<Patient | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM patients WHERE id = ?", [id]);
  return r ? toPatient(r) : null;
}
export async function findPatientByRut(rut: string): Promise<Patient | null> {
  if (!cleanRut(rut)) return null;
  await ensureDb();
  const r = await pgOne("SELECT * FROM patients WHERE rut = ?", [formatRut(rut)]);
  return r ? toPatient(r) : null;
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
async function findPatientByContact(name: string, phone: string, email: string): Promise<Patient | null> {
  await ensureDb();
  const first = norm(name).split(/\s+/)[0] || "";
  const same = (p: Patient) => !!first && norm(p.firstName).split(/\s+/)[0] === first;
  const k = phoneKey(phone);
  if (k.length === 8) {
    const hit = (await pgAll("SELECT * FROM patients WHERE phone_key = ? ORDER BY ficha", [k])).map(toPatient).find(same);
    if (hit) return hit;
  }
  if (email) {
    const hit = (await pgAll("SELECT * FROM patients WHERE lower(email) = lower(?) ORDER BY ficha", [email])).map(toPatient).find(same);
    if (hit) return hit;
  }
  return null;
}
export async function searchPatients(q: { text?: string; phone?: string; email?: string; gender?: string }, limit = 200): Promise<{ total: number; list: Patient[] }> {
  await ensureDb();
  const where: string[] = [], args: (string | number)[] = [];
  const text = (q.text || "").trim();
  if (text) {
    const rut = cleanRut(text);
    for (const w of text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/)) {
      where.push(`(lower(first_name || ' ' || last_name1 || ' ' || last_name2) LIKE ? OR CAST(ficha AS TEXT) = ? OR replace(replace(rut,'.',''),'-','') LIKE ?)`);
      args.push(`%${w}%`, w, rut.length >= 3 ? `${rut}%` : "\u0000");
    }
  }
  if (q.phone?.trim()) { where.push("phone_key LIKE ?"); args.push(`%${q.phone.replace(/\D/g, "").slice(-8)}%`); }
  if (q.email?.trim()) { where.push("lower(email) LIKE ?"); args.push(`%${q.email.trim().toLowerCase()}%`); }
  if (q.gender) { where.push("gender = ?"); args.push(q.gender); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = Number((await pgOne(`SELECT COUNT(*) AS n FROM patients ${w}`, args))?.n ?? 0);
  const list = (await pgAll(`SELECT * FROM patients ${w} ORDER BY ficha DESC LIMIT ?`, [...args, limit])).map(toPatient);
  return { total, list };
}
export async function patientOptions(): Promise<{ id: string; label: string }[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM patients ORDER BY first_name, last_name1")).map(toPatient)
    .map(p => ({ id: p.id, label: `${fullName(p)}${p.rut ? ` · ${p.rut}` : ""} · ficha ${p.ficha}` }));
}

export function splitName(full: string): Pick<Patient, "firstName" | "lastName1" | "lastName2"> {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return { firstName: w[0] || "", lastName1: "", lastName2: "" };
  if (w.length === 2) return { firstName: w[0], lastName1: w[1], lastName2: "" };
  return { firstName: w.slice(0, -2).join(" "), lastName1: w[w.length - 2], lastName2: w[w.length - 1] };
}

export async function patientFor(input: { rut?: string; name: string; phone: string; email: string }): Promise<Patient> {
  const byRut = input.rut ? await findPatientByRut(input.rut) : null;
  if (byRut) return byRut;
  const byContact = await findPatientByContact(input.name, input.phone, input.email);
  if (byContact) {
    if (input.rut && !byContact.rut) await updatePatient(byContact.id, { ...byContact, rut: input.rut });
    return byContact;
  }
  return createPatient({ ...splitName(input.name), rut: input.rut || "", phone: input.phone, email: input.email, birthdate: "", note: "" });
}
export async function setBookingRut(bookingId: string, rut: string) {
  await ensureDb();
  await pgRun("UPDATE bookings SET rut = ? WHERE id = ?", [rut, bookingId]);
}
export async function setBookingPatient(bookingId: string, patientId: string) {
  await ensureDb();
  await pgRun("UPDATE bookings SET patient_id = ? WHERE id = ?", [patientId, bookingId]);
}

export async function linkPendingBookings() {
  await ensureDb();
  const rows = await pgAll(
    `SELECT id, name, phone, email, deposit, payment_id, payment_status, professional_id, treatment_name, date, created_at, rut
     FROM bookings WHERE patient_id = '' AND kind = 'paciente' AND status IN ('confirmada','atendida')`,
  );
  for (const r of rows) {
    const p = await patientFor({ rut: S(r.rut) || undefined, name: S(r.name), phone: S(r.phone), email: S(r.email) });
    await setBookingPatient(S(r.id), p.id);
    const pid = S(r.payment_id);
    if (Number(r.deposit) > 0 && S(r.payment_status) === "approved" && pid && !pid.startsWith("sim-")) {
      const exists = await pgOne("SELECT 1 FROM payments WHERE booking_id = ? AND method = 'mercadopago'", [S(r.id)]);
      if (!exists) {
        await insertPayment({
          patientId: p.id, bookingId: S(r.id), professionalId: S(r.professional_id), concept: `Abono web · ${S(r.treatment_name)}`,
          amount: Number(r.deposit), method: "mercadopago", date: S(r.created_at).slice(0, 10) || todayCL(), planId: "", createdBy: "Web",
        });
      }
    }
  }
}

export async function bookingPatientIds(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  await ensureDb();
  const rows = await pgAll(`SELECT id, patient_id FROM bookings WHERE id IN (${ids.map(() => "?").join(",")}) AND patient_id <> ''`, ids);
  return Object.fromEntries(rows.map(r => [S(r.id), S(r.patient_id)]));
}

export async function bookingsOfPatient(patientId: string): Promise<Booking[]> {
  await ensureDb();
  const rows = await pgAll("SELECT * FROM bookings WHERE patient_id = ? ORDER BY date DESC, start DESC", [patientId]);
  return rows.map(r => ({
    id: S(r.id), treatmentId: S(r.treatment_id), treatmentName: S(r.treatment_name), price: Number(r.price), deposit: Number(r.deposit),
    duration: Number(r.duration), date: S(r.date), start: S(r.start), end: S(r.end), name: S(r.name), phone: S(r.phone), email: S(r.email),
    note: S(r.note), status: r.status as Booking["status"], paymentId: S(r.payment_id), paymentStatus: S(r.payment_status), source: S(r.source),
    createdAt: S(r.created_at), expiresAt: S(r.expires_at), professionalId: S(r.professional_id), professionalName: S(r.professional_name),
    kind: "paciente", gcalEventId: S(r.gcal_event_id), room: normalizeRoom(r.room),
  }));
}

/* Pagos (ventas) */
export const METHODS: Record<string, string> = {
  efectivo: "Efectivo", debito: "Débito", credito: "Crédito", transferencia: "Transferencia", mercadopago: "Mercado Pago (web)",
};
export type Payment = {
  id: string; receipt: number; patientId: string; bookingId: string; professionalId: string; concept: string; amount: number;
  method: string; date: string; planId: string; createdBy: string; createdAt: string; voidedAt: string; voidedBy: string;
};
const toPayment = (r: Row): Payment => ({
  id: S(r.id), receipt: Number(r.receipt), patientId: S(r.patient_id), bookingId: S(r.booking_id), professionalId: S(r.professional_id),
  concept: S(r.concept), amount: Number(r.amount), method: S(r.method), date: S(r.date), planId: S(r.plan_id),
  createdBy: S(r.created_by), createdAt: S(r.created_at), voidedAt: S(r.voided_at), voidedBy: S(r.voided_by),
});
export async function insertPayment(p: Omit<Payment, "id" | "receipt" | "createdAt" | "voidedAt" | "voidedBy">): Promise<Payment> {
  await ensureDb();
  const full: Payment = { ...p, id: uid(), receipt: await nextNumber("payments", "receipt"), createdAt: now(), voidedAt: "", voidedBy: "" };
  await pgRun(
    `INSERT INTO payments (id,receipt,patient_id,booking_id,professional_id,concept,amount,method,date,plan_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [full.id, full.receipt, full.patientId, full.bookingId, full.professionalId, full.concept, full.amount, full.method, full.date, full.planId, full.createdBy, full.createdAt],
  );
  return full;
}
export async function voidPayment(id: string, by: string) {
  await ensureDb();
  await pgRun("UPDATE payments SET voided_at = ?, voided_by = ? WHERE id = ? AND voided_at = ''", [now(), by, id]);
}
export async function paymentsOfPatient(patientId: string): Promise<Payment[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM payments WHERE patient_id = ? ORDER BY date DESC, receipt DESC", [patientId])).map(toPayment);
}
export async function paymentsBetween(from: string, to: string, professionalId = ""): Promise<(Payment & { patientName: string })[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT pay.*, p.first_name, p.last_name1, p.last_name2 FROM payments pay LEFT JOIN patients p ON p.id = pay.patient_id
     WHERE pay.date >= ? AND pay.date <= ? ${professionalId ? "AND pay.professional_id = ?" : ""} ORDER BY pay.date DESC, pay.receipt DESC`,
    [from, to, ...(professionalId ? [professionalId] : [])],
  );
  return rows.map(r => ({ ...toPayment(r), patientName: fullName({ firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2) }) || "—" }));
}
export async function paidForBooking(bookingId: string): Promise<number> {
  await ensureDb();
  return Number((await pgOne("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE booking_id = ? AND voided_at = ''", [bookingId]))?.n ?? 0);
}

/* Presupuestos */
export type QuoteItem = { treatmentId: string; name: string; qty: number; price: number };
export type QuoteStatus = "borrador" | "enviado" | "aceptado" | "rechazado";
export type Quote = {
  id: string; number: number; token: string; patientId: string; date: string; validDays: number; items: QuoteItem[]; note: string;
  total: number; status: QuoteStatus; createdBy: string; createdAt: string; sentAt: string; sentBy: string; answeredAt: string;
};
const toQuote = (r: Row): Quote => ({
  id: S(r.id), number: Number(r.number), token: S(r.token), patientId: S(r.patient_id), date: S(r.date), validDays: Number(r.valid_days),
  items: JSON.parse(S(r.items) || "[]"), note: S(r.note), total: Number(r.total), status: r.status as QuoteStatus,
  createdBy: S(r.created_by), createdAt: S(r.created_at), sentAt: S(r.sent_at), sentBy: S(r.sent_by), answeredAt: S(r.answered_at),
});
export const quoteExpires = (q: Pick<Quote, "date" | "validDays">) => addDays(q.date, q.validDays);
export async function createQuote(q: Pick<Quote, "patientId" | "date" | "validDays" | "items" | "note" | "createdBy">): Promise<Quote> {
  await ensureDb();
  const total = q.items.reduce((s, i) => s + i.qty * i.price, 0);
  const full: Quote = { ...q, id: uid(), number: await nextNumber("quotes", "number"), token: crypto.randomBytes(18).toString("base64url"), total, status: "borrador", createdAt: now(), sentAt: "", sentBy: "", answeredAt: "" };
  await pgRun(
    `INSERT INTO quotes (id,number,token,patient_id,date,valid_days,items,note,total,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [full.id, full.number, full.token, full.patientId, full.date, full.validDays, JSON.stringify(full.items), full.note, full.total, full.status, full.createdBy, full.createdAt],
  );
  return full;
}
export async function getQuote(id: string): Promise<Quote | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM quotes WHERE id = ?", [id]);
  return r ? toQuote(r) : null;
}
export async function getQuoteByToken(token: string): Promise<Quote | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM quotes WHERE token = ?", [token]);
  return r ? toQuote(r) : null;
}
export async function markQuoteSent(id: string, by: string) {
  await ensureDb();
  await pgRun("UPDATE quotes SET status = CASE WHEN status = 'borrador' THEN 'enviado' ELSE status END, sent_at = ?, sent_by = ? WHERE id = ?", [now(), by, id]);
}
export async function setQuoteStatus(id: string, status: QuoteStatus) {
  await ensureDb();
  await pgRun("UPDATE quotes SET status = ?, answered_at = ? WHERE id = ?", [status, status === "aceptado" || status === "rechazado" ? now() : "", id]);
}
export async function listQuotes(status?: QuoteStatus[]): Promise<(Quote & { patientName: string; patientPhone: string })[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT q.*, p.first_name, p.last_name1, p.last_name2, p.phone FROM quotes q LEFT JOIN patients p ON p.id = q.patient_id
     ${status?.length ? `WHERE q.status IN (${status.map(() => "?").join(",")})` : ""} ORDER BY q.date DESC, q.number DESC`,
    status || [],
  );
  return rows.map(r => ({ ...toQuote(r), patientName: fullName({ firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2) }), patientPhone: S(r.phone) }));
}
export async function quotesOfPatient(patientId: string): Promise<Quote[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM quotes WHERE patient_id = ? ORDER BY date DESC, number DESC", [patientId])).map(toQuote);
}
export async function countQuotes(): Promise<Record<QuoteStatus, number>> {
  await ensureDb();
  const out: Record<QuoteStatus, number> = { borrador: 0, enviado: 0, aceptado: 0, rechazado: 0 };
  for (const r of await pgAll("SELECT status, COUNT(*) AS n FROM quotes GROUP BY status")) out[r.status as QuoteStatus] = Number(r.n);
  return out;
}

/* Planes de sesiones */
export type Plan = {
  id: string; patientId: string; treatmentId: string; name: string; sessions: number; price: number;
  startDate: string; endDate: string; closedAt: string; createdBy: string; createdAt: string; used: number;
};
const toPlan = (r: Row): Plan => ({
  id: S(r.id), patientId: S(r.patient_id), treatmentId: S(r.treatment_id), name: S(r.name), sessions: Number(r.sessions), price: Number(r.price),
  startDate: S(r.start_date), endDate: S(r.end_date), closedAt: S(r.closed_at), createdBy: S(r.created_by), createdAt: S(r.created_at), used: Number(r.used ?? 0),
});
const PLAN_SELECT = "SELECT pl.*, (SELECT COUNT(*) FROM plan_sessions s WHERE s.plan_id = pl.id) AS used FROM plans pl";
export const planActive = (p: Plan, today = todayCL()) => !p.closedAt && p.used < p.sessions && p.endDate >= today;
export async function createPlan(p: Omit<Plan, "id" | "closedAt" | "createdAt" | "used">): Promise<Plan> {
  await ensureDb();
  const full: Plan = { ...p, id: uid(), closedAt: "", createdAt: now(), used: 0 };
  await pgRun(
    `INSERT INTO plans (id,patient_id,treatment_id,name,sessions,price,start_date,end_date,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [full.id, full.patientId, full.treatmentId, full.name, full.sessions, full.price, full.startDate, full.endDate, full.createdBy, full.createdAt],
  );
  return full;
}
export async function getPlan(id: string): Promise<Plan | null> {
  await ensureDb();
  const r = await pgOne(`${PLAN_SELECT} WHERE pl.id = ?`, [id]);
  return r ? toPlan(r) : null;
}
export async function plansOfPatient(patientId: string): Promise<Plan[]> {
  await ensureDb();
  return (await pgAll(`${PLAN_SELECT} WHERE pl.patient_id = ? ORDER BY pl.start_date DESC`, [patientId])).map(toPlan);
}
export async function listPlans(): Promise<(Plan & { patientName: string })[]> {
  await ensureDb();
  const rows = await pgAll(`SELECT x.*, p.first_name, p.last_name1, p.last_name2 FROM (${PLAN_SELECT}) x LEFT JOIN patients p ON p.id = x.patient_id ORDER BY x.start_date DESC`);
  return rows.map(r => ({ ...toPlan(r), patientName: fullName({ firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2) }) }));
}
export async function addPlanSession(planId: string, s: { date: string; bookingId: string; professionalId: string; createdBy: string }) {
  await ensureDb();
  await pgRun(
    "INSERT INTO plan_sessions (id,plan_id,date,booking_id,professional_id,created_by,created_at) VALUES (?,?,?,?,?,?,?)",
    [uid(), planId, s.date, s.bookingId, s.professionalId, s.createdBy, now()],
  );
}
export async function planSessions(planId: string): Promise<{ id: string; date: string; professionalId: string; createdBy: string }[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM plan_sessions WHERE plan_id = ? ORDER BY date, created_at", [planId]))
    .map(r => ({ id: S(r.id), date: S(r.date), professionalId: S(r.professional_id), createdBy: S(r.created_by) }));
}
export async function planNameForBooking(bookingId: string): Promise<string> {
  await ensureDb();
  const r = await pgOne("SELECT pl.name FROM plan_sessions s JOIN plans pl ON pl.id = s.plan_id WHERE s.booking_id = ?", [bookingId]);
  return r ? S(r.name) : "";
}
export async function planSessionForBooking(bookingId: string): Promise<boolean> {
  await ensureDb();
  return !!(await pgOne("SELECT 1 FROM plan_sessions WHERE booking_id = ?", [bookingId]));
}
export async function removeLastPlanSession(planId: string) {
  await ensureDb();
  await pgRun("DELETE FROM plan_sessions WHERE id = (SELECT id FROM plan_sessions WHERE plan_id = ? ORDER BY created_at DESC LIMIT 1)", [planId]);
}
export async function closePlan(id: string) {
  await ensureDb();
  await pgRun("UPDATE plans SET closed_at = ? WHERE id = ? AND closed_at = ''", [now(), id]);
}

/* Notas clínicas y registro de accesos */
export type ClinicalNote = { id: string; patientId: string; bookingId: string; professionalId: string; professionalName: string; text: string; amends: string; createdAt: string };
const toNote = (r: Row): ClinicalNote => ({
  id: S(r.id), patientId: S(r.patient_id), bookingId: S(r.booking_id), professionalId: S(r.professional_id),
  professionalName: S(r.professional_name), text: S(r.text), amends: S(r.amends), createdAt: S(r.created_at),
});
export async function addClinicalNote(n: Omit<ClinicalNote, "id" | "createdAt">) {
  await ensureDb();
  await pgRun(
    "INSERT INTO clinical_notes (id,patient_id,booking_id,professional_id,professional_name,text,amends,created_at) VALUES (?,?,?,?,?,?,?,?)",
    [uid(), n.patientId, n.bookingId, n.professionalId, n.professionalName, n.text, n.amends, now()],
  );
}
export async function notesOfPatient(patientId: string): Promise<ClinicalNote[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM clinical_notes WHERE patient_id = ? ORDER BY created_at DESC", [patientId])).map(toNote);
}
export async function countNotes(patientId: string): Promise<number> {
  await ensureDb();
  return Number((await pgOne("SELECT COUNT(*) AS n FROM clinical_notes WHERE patient_id = ?", [patientId]))?.n ?? 0);
}
export async function logClinicalAccess(user: { id: string; name: string }, patientId: string, action: string) {
  await ensureDb();
  await pgRun("INSERT INTO clinical_access (at,user_id,user_name,patient_id,action) VALUES (?,?,?,?,?)", [now(), user.id, user.name, patientId, action]);
}
export async function accessLog(patientId: string, limit = 30): Promise<{ at: string; userName: string; action: string }[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM clinical_access WHERE patient_id = ? ORDER BY at DESC LIMIT ?", [patientId, limit]))
    .map(r => ({ at: S(r.at), userName: S(r.user_name), action: S(r.action) }));
}

/* Fichas con plantilla */
export type FormValue = string | string[] | { zona: string; producto: string; cantidad: string; lote: string; obs: string }[];
export type ClinicalForm = { id: string; patientId: string; bookingId: string; type: string; data: Record<string, FormValue>; professionalId: string; professionalName: string; createdAt: string; template?: FormTemplate };
const toForm = (r: Row): ClinicalForm => ({
  id: S(r.id), patientId: S(r.patient_id), bookingId: S(r.booking_id), type: S(r.type), data: JSON.parse(S(r.data) || "{}"),
  professionalId: S(r.professional_id), professionalName: S(r.professional_name), createdAt: S(r.created_at),
  template: r.template ? JSON.parse(S(r.template)) as FormTemplate : undefined,
});
export async function addClinicalForm(f: Omit<ClinicalForm, "id" | "createdAt">): Promise<string> {
  await ensureDb();
  const id = uid();
  await pgRun(
    "INSERT INTO clinical_forms (id,patient_id,booking_id,type,data,professional_id,professional_name,created_at,template) VALUES (?,?,?,?,?,?,?,?,?)",
    [id, f.patientId, f.bookingId, f.type, JSON.stringify(f.data), f.professionalId, f.professionalName, now(), f.template ? JSON.stringify(f.template) : ""],
  );
  return id;
}
export async function formsOfPatient(patientId: string): Promise<ClinicalForm[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM clinical_forms WHERE patient_id = ? ORDER BY created_at DESC", [patientId])).map(toForm);
}
export async function getClinicalForm(id: string): Promise<ClinicalForm | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM clinical_forms WHERE id = ?", [id]);
  return r ? toForm(r) : null;
}

/* Consentimientos firmados (inmutables con FES y PDF congelado) */
export type Consent = {
  id: string; patientId: string; template: string; procedure: string; body: string; photoClinical: boolean; photoMarketing: boolean;
  signerName: string; signerRut: string; patientSignature: string; professionalSignature: string; professionalId: string; professionalName: string; createdAt: string;
  status: string; documentCode: string; signedContentSnapshot: string; contentSha256: string; pdfSha256: string;
  signedAt: string; signerIp: string; signerUserAgent: string; signerEmail: string;
  otpSentAt: string; otpVerifiedAt: string; otpEmailMessageId: string;
  pdfStorageKey: string; pdfUrl: string; hasPdf: boolean;
  patientCopySentAt: string; patientCopyMessageId: string;
  professionalTitle: string; professionalRut: string; professionalRnpi: string;
};
const CONSENT_COLS = `id,patient_id,template,procedure,body,photo_clinical,photo_marketing,signer_name,signer_rut,patient_signature,professional_signature,professional_id,professional_name,created_at,status,document_code,signed_content_snapshot,content_sha256,pdf_sha256,signed_at,signer_ip,signer_user_agent,signer_email,otp_sent_at,otp_verified_at,otp_email_message_id,pdf_storage_key,pdf_url,(pdf_bytes IS NOT NULL) AS has_pdf,patient_copy_sent_at,patient_copy_message_id,professional_title,professional_rut,professional_rnpi`;
const toConsent = (r: Row): Consent => ({
  id: S(r.id), patientId: S(r.patient_id), template: S(r.template), procedure: S(r.procedure), body: S(r.body),
  photoClinical: !!r.photo_clinical, photoMarketing: !!r.photo_marketing, signerName: S(r.signer_name), signerRut: S(r.signer_rut),
  patientSignature: S(r.patient_signature), professionalSignature: S(r.professional_signature),
  professionalId: S(r.professional_id), professionalName: S(r.professional_name), createdAt: S(r.created_at),
  status: S(r.status) || "FIRMADO", documentCode: S(r.document_code), signedContentSnapshot: S(r.signed_content_snapshot),
  contentSha256: S(r.content_sha256), pdfSha256: S(r.pdf_sha256),
  signedAt: S(r.signed_at) || S(r.created_at), signerIp: S(r.signer_ip), signerUserAgent: S(r.signer_user_agent), signerEmail: S(r.signer_email),
  otpSentAt: S(r.otp_sent_at), otpVerifiedAt: S(r.otp_verified_at), otpEmailMessageId: S(r.otp_email_message_id),
  pdfStorageKey: S(r.pdf_storage_key), pdfUrl: S(r.pdf_url), hasPdf: Boolean(r.has_pdf),
  patientCopySentAt: S(r.patient_copy_sent_at), patientCopyMessageId: S(r.patient_copy_message_id),
  professionalTitle: S(r.professional_title), professionalRut: S(r.professional_rut), professionalRnpi: S(r.professional_rnpi),
});

/** Genera el próximo código único legible del consentimiento (ej. MAGNOLIA-CI-2026-00001). */
export async function nextConsentDocumentCode(): Promise<string> {
  await ensureDb();
  const year = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric" }).format(new Date())) || new Date().getUTCFullYear();
  const row = await pgOne<{ seq: number }>(
    `INSERT INTO consent_counters (year, seq) VALUES (?, 1)
     ON CONFLICT (year) DO UPDATE SET seq = consent_counters.seq + 1
     RETURNING seq`,
    [year],
  );
  const seq = Number(row?.seq ?? 1);
  return `MAGNOLIA-CI-${year}-${String(seq).padStart(5, "0")}`;
}

export type NewConsentInput = {
  id?: string;
  patientId: string; template: string; procedure: string; body: string; photoClinical: boolean; photoMarketing: boolean;
  signerName: string; signerRut: string; patientSignature: string; professionalSignature: string;
  professionalId: string; professionalName: string;
  documentCode?: string; signedContentSnapshot?: string; contentSha256?: string; pdfSha256?: string;
  signedAt?: string; signerIp?: string; signerUserAgent?: string; signerEmail?: string;
  otpSentAt?: string; otpVerifiedAt?: string; otpEmailMessageId?: string;
  pdfStorageKey?: string; pdfUrl?: string; pdfBytes?: Uint8Array | Buffer | null;
  professionalTitle?: string; professionalRut?: string; professionalRnpi?: string;
};

export async function addConsent(c: NewConsentInput): Promise<string> {
  await ensureDb();
  const id = c.id || uid();
  const createdAt = c.signedAt || now();
  const pdfUrl = c.pdfUrl || `/api/consentimientos/${id}/pdf`;
  const pdfBuf = c.pdfBytes ? Buffer.from(c.pdfBytes) : null;
  await pgRun(
    `INSERT INTO consents (
      id,patient_id,template,procedure,body,photo_clinical,photo_marketing,signer_name,signer_rut,
      patient_signature,professional_signature,professional_id,professional_name,created_at,
      status,document_code,signed_content_snapshot,content_sha256,pdf_sha256,signed_at,
      signer_ip,signer_user_agent,signer_email,otp_sent_at,otp_verified_at,otp_email_message_id,
      pdf_storage_key,pdf_url,pdf_bytes,professional_title,professional_rut,professional_rnpi
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id, c.patientId, c.template, c.procedure, c.body, c.photoClinical ? 1 : 0, c.photoMarketing ? 1 : 0,
      c.signerName, c.signerRut, c.patientSignature, c.professionalSignature, c.professionalId, c.professionalName, createdAt,
      "FIRMADO", c.documentCode || "", c.signedContentSnapshot || "", c.contentSha256 || "", c.pdfSha256 || "", createdAt,
      c.signerIp || "", c.signerUserAgent || "", c.signerEmail || "", c.otpSentAt || "", c.otpVerifiedAt || "", c.otpEmailMessageId || "",
      c.pdfStorageKey || "", pdfUrl, pdfBuf, c.professionalTitle || "", c.professionalRut || "", c.professionalRnpi || "",
    ],
  );
  return id;
}

export async function markConsentPatientCopySent(id: string, sentAt: string, messageId: string): Promise<void> {
  await ensureDb();
  await pgRun(
    "UPDATE consents SET patient_copy_sent_at = ?, patient_copy_message_id = ? WHERE id = ? AND patient_copy_sent_at = ''",
    [sentAt, messageId, id],
  );
}

export async function consentsOfPatient(patientId: string): Promise<Consent[]> {
  await ensureDb();
  return (await pgAll(`SELECT ${CONSENT_COLS} FROM consents WHERE patient_id = ? ORDER BY created_at DESC`, [patientId])).map(toConsent);
}

export async function getConsent(id: string): Promise<Consent | null> {
  await ensureDb();
  const r = await pgOne(`SELECT ${CONSENT_COLS} FROM consents WHERE id = ?`, [id]);
  return r ? toConsent(r) : null;
}

export async function getConsentPdfBytes(id: string): Promise<Buffer | null> {
  await ensureDb();
  const r = await pgOne<{ pdf_bytes: Buffer | null }>("SELECT pdf_bytes FROM consents WHERE id = ?", [id]);
  return r?.pdf_bytes ? Buffer.from(r.pdf_bytes) : null;
}

/* Fotos clínicas */
export type ClinicalPhoto = { id: string; patientId: string; file: string; takenOn: string; label: string; uploadedBy: string; createdAt: string };
const toPhoto = (r: Row): ClinicalPhoto => ({ id: S(r.id), patientId: S(r.patient_id), file: S(r.file), takenOn: S(r.taken_on), label: S(r.label), uploadedBy: S(r.uploaded_by), createdAt: S(r.created_at) });
export async function addPhoto(p: Omit<ClinicalPhoto, "id" | "createdAt">): Promise<string> {
  await ensureDb();
  const id = uid();
  await pgRun(
    "INSERT INTO clinical_photos (id,patient_id,file,taken_on,label,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?)",
    [id, p.patientId, p.file, p.takenOn, p.label, p.uploadedBy, now()],
  );
  return id;
}
export async function photosOfPatient(patientId: string): Promise<ClinicalPhoto[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM clinical_photos WHERE patient_id = ? AND deleted_at = '' ORDER BY taken_on DESC, created_at", [patientId])).map(toPhoto);
}
export async function getPhoto(id: string): Promise<ClinicalPhoto | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM clinical_photos WHERE id = ? AND deleted_at = ''", [id]);
  return r ? toPhoto(r) : null;
}
export async function hidePhoto(id: string, by: string) {
  await ensureDb();
  await pgRun("UPDATE clinical_photos SET deleted_at = ?, deleted_by = ? WHERE id = ?", [now(), by, id]);
}

/* Pedidos a distancia */
export type RemoteRequest = {
  token: string; patientId: string; kind: "anamnesis" | "consentimiento"; template: string; procedure: string;
  professionalId: string; professionalName: string; createdAt: string; expiresAt: string; completedAt: string; resultId: string;
  body: string; verifyCode: string; documentCode: string; otpSentAt: string; otpEmailMessageId: string;
};
const toRemote = (r: Row): RemoteRequest => ({
  token: S(r.token), patientId: S(r.patient_id), kind: r.kind === "consentimiento" ? "consentimiento" : "anamnesis", template: S(r.template),
  procedure: S(r.procedure), professionalId: S(r.professional_id), professionalName: S(r.professional_name), createdAt: S(r.created_at),
  expiresAt: S(r.expires_at), completedAt: S(r.completed_at), resultId: S(r.result_id),
  body: S(r.body), verifyCode: S(r.verify_code), documentCode: S(r.document_code),
  otpSentAt: S(r.otp_sent_at), otpEmailMessageId: S(r.otp_email_message_id),
});
export async function createRemoteRequest(
  r: Pick<RemoteRequest, "patientId" | "kind" | "template" | "procedure" | "professionalId" | "professionalName"> & { body?: string; verifyCode?: string; documentCode?: string },
): Promise<RemoteRequest> {
  await ensureDb();
  const documentCode = r.documentCode || (r.kind === "consentimiento" ? await nextConsentDocumentCode() : "");
  const full: RemoteRequest = {
    ...r,
    body: r.body || "",
    verifyCode: r.verifyCode || "",
    documentCode,
    otpSentAt: "",
    otpEmailMessageId: "",
    token: crypto.randomBytes(24).toString("base64url"),
    createdAt: now(),
    expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(),
    completedAt: "",
    resultId: "",
  };
  await pgRun(
    "INSERT INTO remote_requests (token,patient_id,kind,template,procedure,professional_id,professional_name,created_at,expires_at,body,verify_code,document_code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    [full.token, full.patientId, full.kind, full.template, full.procedure, full.professionalId, full.professionalName, full.createdAt, full.expiresAt, full.body, full.verifyCode, full.documentCode],
  );
  return full;
}
export async function getRemoteRequest(token: string): Promise<RemoteRequest | null> {
  await ensureDb();
  const r = await pgOne("SELECT * FROM remote_requests WHERE token = ?", [token]);
  return r ? toRemote(r) : null;
}
export async function completeRemoteRequest(token: string, resultId: string): Promise<boolean> {
  await ensureDb();
  return (await pgRun("UPDATE remote_requests SET completed_at = ?, result_id = ? WHERE token = ? AND completed_at = ''", [now(), resultId, token])).changes > 0;
}
export async function setRemoteResult(token: string, resultId: string) {
  await ensureDb();
  await pgRun("UPDATE remote_requests SET result_id = ? WHERE token = ?", [resultId, token]);
}
export async function setRemoteVerifyCode(token: string, code: string, opts?: { sentAt?: string; messageId?: string }) {
  await ensureDb();
  await pgRun(
    "UPDATE remote_requests SET verify_code = ?, otp_sent_at = ?, otp_email_message_id = ? WHERE token = ? AND completed_at = ''",
    [code, opts?.sentAt || now(), opts?.messageId || "", token],
  );
}
export async function pendingRemoteRequests(patientId: string): Promise<RemoteRequest[]> {
  await ensureDb();
  return (await pgAll("SELECT * FROM remote_requests WHERE patient_id = ? AND completed_at = '' AND expires_at > ? ORDER BY created_at DESC", [patientId, now()])).map(toRemote);
}

/* Controles */
export type ControlDue = { formId: string; patientId: string; patientName: string; phone: string; email: string; date: string; professionalName: string; hasLaterBooking: boolean };
export async function controlsDue(): Promise<ControlDue[]> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT f.id, f.patient_id, f.data, f.professional_name, f.created_at, p.first_name, p.last_name1, p.last_name2, p.phone, p.email
     FROM clinical_forms f JOIN patients p ON p.id = f.patient_id WHERE f.type IN ('plan','evolucion') AND f.data LIKE '%"control":"%' ORDER BY f.created_at DESC`,
  );
  const seen = new Set<string>(), out: ControlDue[] = [];
  for (const r of rows) {
    const pid = S(r.patient_id);
    if (seen.has(pid)) continue;
    seen.add(pid);
    const date = String((JSON.parse(S(r.data)) as Record<string, unknown>).control || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const later = await pgOne(
      "SELECT 1 FROM bookings WHERE patient_id = ? AND date >= ? AND date >= ? AND status IN ('confirmada','atendida') LIMIT 1",
      [pid, S(r.created_at).slice(0, 10), addDays(date, -7)],
    );
    out.push({
      formId: S(r.id), patientId: pid,
      patientName: fullName({ firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2) }),
      phone: S(r.phone), email: S(r.email), date, professionalName: S(r.professional_name), hasLaterBooking: !!later,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export async function controlReminded(formId: string): Promise<boolean> {
  await ensureDb();
  return !!(await pgOne("SELECT 1 FROM control_reminders WHERE form_id = ?", [formId]));
}
export async function markControlReminded(formId: string, channel: string) {
  await ensureDb();
  await pgRun("INSERT INTO control_reminders (form_id, sent_at, channel) VALUES (?,?,?) ON CONFLICT (form_id) DO NOTHING", [formId, now(), channel]);
}

export async function lapsedPatients(months: number): Promise<{ patientId: string; patientName: string; phone: string; lastDate: string; lastTreatment: string }[]> {
  await ensureDb();
  const cutoff = addDays(todayCL(), -Math.round(months * 30.4));
  const rows = await pgAll(
    `SELECT p.id, p.first_name, p.last_name1, p.last_name2, p.phone, MAX(b.date) AS last_date,
      (SELECT treatment_name FROM bookings b2 WHERE b2.patient_id = p.id AND b2.status IN ('atendida','confirmada') ORDER BY b2.date DESC LIMIT 1) AS last_t
     FROM patients p JOIN bookings b ON b.patient_id = p.id AND b.status IN ('atendida','confirmada')
     GROUP BY p.id, p.first_name, p.last_name1, p.last_name2, p.phone HAVING MAX(b.date) < ? ORDER BY last_date DESC`,
    [cutoff],
  );
  return rows.map(r => ({
    patientId: S(r.id), patientName: fullName({ firstName: S(r.first_name), lastName1: S(r.last_name1), lastName2: S(r.last_name2) }),
    phone: S(r.phone), lastDate: S(r.last_date), lastTreatment: S(r.last_t),
  }));
}

export async function patientSubscriptions(patientId: string): Promise<{ endpoint: string; p256dh: string; auth: string; promos: boolean }[]> {
  await ensureDb();
  return (await pgAll(
    `SELECT DISTINCT s.* FROM push_subscriptions s JOIN booking_push bp ON bp.endpoint = s.endpoint
     JOIN bookings b ON b.id = bp.booking_id WHERE b.patient_id = ?`,
    [patientId],
  )).map(r => ({ endpoint: S(r.endpoint), p256dh: S(r.p256dh), auth: S(r.auth), promos: !!r.promos }));
}

export type ImportRow = { firstName: string; lastName1: string; lastName2: string; rut: string; phone: string; email: string; birthdate: string; gender: string; address: string; comuna: string; prevision: string };
export async function importPatients(rows: ImportRow[]): Promise<{ created: number; duplicates: number }> {
  await ensureDb();
  let created = 0, duplicates = 0;
  await pgTransaction(async () => {
    for (const r of rows) {
      const name = [r.firstName, r.lastName1, r.lastName2].join(" ");
      if ((r.rut && await findPatientByRut(r.rut)) || await findPatientByContact(name, r.phone, r.email)) { duplicates++; continue; }
      await createPatient({ ...r, note: "" });
      created++;
    }
  });
  return { created, duplicates };
}

export async function quickToken(patientId: string): Promise<string> {
  await ensureDb();
  const r = await pgOne("SELECT quick_token FROM patients WHERE id = ?", [patientId]);
  if (r && S(r.quick_token)) return S(r.quick_token);
  const t = crypto.randomBytes(18).toString("base64url");
  await pgRun("UPDATE patients SET quick_token = ? WHERE id = ?", [t, patientId]);
  return t;
}
export async function patientByQuickToken(token: string): Promise<Patient | null> {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return null;
  await ensureDb();
  const r = await pgOne("SELECT * FROM patients WHERE quick_token = ?", [token]);
  return r ? toPatient(r) : null;
}
export async function patientByRutAndPhone(rut: string, phone: string): Promise<Patient | null> {
  const k = phoneKey(phone);
  if (!cleanRut(rut) || k.length < 8) return null;
  await ensureDb();
  const r = await pgOne("SELECT * FROM patients WHERE rut = ? AND phone_key = ?", [formatRut(rut), k]);
  return r ? toPatient(r) : null;
}

export type QuickOption = { key: string; treatmentId: string; treatmentName: string; professionalId: string; professionalName: string; withPlan: boolean; detail: string };
export async function quickOptions(patientId: string): Promise<QuickOption[]> {
  const out: QuickOption[] = [];
  const bookings = (await bookingsOfPatient(patientId)).filter(b => b.status === "atendida" || b.status === "confirmada");
  const lastPro = async (tid: string) => {
    const b = bookings.find(x => x.treatmentId === tid && x.professionalId);
    if (!b) return undefined;
    const pros = await professionalsForTreatment(tid);
    return pros.some(p => p.id === b.professionalId) ? b : undefined;
  };
  for (const pl of (await plansOfPatient(patientId)).filter(p => planActive(p))) {
    const lb = await lastPro(pl.treatmentId);
    out.push({
      key: `plan:${pl.id}`, treatmentId: pl.treatmentId, treatmentName: pl.name,
      professionalId: lb?.professionalId || "", professionalName: lb?.professionalName || "",
      withPlan: true, detail: `Sesión ${pl.used + 1} de ${pl.sessions}`,
    });
  }
  const since = addDays(todayCL(), -365);
  for (const b of bookings) {
    if (b.date < since || out.some(o => o.treatmentId === b.treatmentId)) continue;
    const lp = await lastPro(b.treatmentId);
    out.push({
      key: `t:${b.treatmentId}`, treatmentId: b.treatmentId, treatmentName: b.treatmentName,
      professionalId: lp?.professionalId || "", professionalName: lp?.professionalName || "",
      withPlan: false, detail: `Última vez el ${b.date.split("-").reverse().join("-")}`,
    });
  }
  return out;
}
