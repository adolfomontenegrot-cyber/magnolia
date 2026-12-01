"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClinician, requireAdmin, requireStaff } from "@/lib/auth";
import { baseUrl } from "@/lib/clinic";
import { getBooking, getProfessional, getTreatment, updateBooking } from "@/lib/db";
import { syncBookingEvent } from "@/lib/agenda";
import { emailReady, sendEmail } from "@/lib/email";
import {
  addClinicalNote, addPlanSession, bookingPatientIds, patientFor, planActive, planSessionForBooking, plansOfPatient, setBookingPatient, closePlan, createPatient, createPlan, createQuote, findPatientByRut, fullName, getPatient, getPlan, getQuote,
  getQuoteByToken, importPatients, insertPayment, logClinicalAccess, markQuoteSent, METHODS, removeLastPlanSession, setQuickNote, setQuoteStatus, updatePatient, voidPayment,
  type PatientInput, type QuoteItem, type QuoteStatus,
} from "@/lib/records";
import { formatRut, rutValid } from "@/lib/rut";
import { addDays, clp, formatDateLong, isValidDate, todayCL } from "@/lib/time";

type Result = { error?: string; ok?: string };
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) || "").trim().slice(0, max);

function readPatient(fd: FormData): PatientInput | string {
  const rut = str(fd, "rut", 20);
  if (rut && !rutValid(rut)) return "El RUT no es válido. Revisa el dígito verificador.";
  const email = str(fd, "email", 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Revisa el correo.";
  const birthdate = str(fd, "birthdate", 10);
  if (birthdate && !isValidDate(birthdate)) return "Revisa la fecha de nacimiento.";
  const firstName = str(fd, "firstName", 60);
  if (!firstName) return "Escribe el nombre.";
  const gender = str(fd, "gender", 20);
  return {
    rut, firstName, lastName1: str(fd, "lastName1", 60), lastName2: str(fd, "lastName2", 60), phone: str(fd, "phone", 30), email, birthdate, note: str(fd, "note", 1000),
    gender: ["Femenino", "Masculino", "Otro"].includes(gender) ? gender : "", address: str(fd, "address", 160), comuna: str(fd, "comuna", 60),
    prevision: str(fd, "prevision", 60), emergency: str(fd, "emergency", 160),
  };
}

/* Pacientes */
export async function savePatientAction(id: string, _: unknown, fd: FormData): Promise<Result> {
  await requireStaff();
  const input = readPatient(fd);
  if (typeof input === "string") return { error: input };
  if (input.rut) {
    const other = await findPatientByRut(input.rut);
    if (other && other.id !== id) return { error: `Ese RUT ya está en la ficha ${other.ficha} (${fullName(other)}).` };
  }
  if (id) {
    if (!(await getPatient(id))) return { error: "No encontramos esa ficha." };
    await updatePatient(id, input);
    revalidatePath(`/panel/pacientes/${id}`);
    return { ok: "Datos guardados." };
  }
  const p = await createPatient(input);
  revalidatePath("/panel/pacientes");
  redirect(`/panel/pacientes/${p.id}`);
}

export async function quickNoteAction(id: string, _: unknown, fd: FormData): Promise<Result> {
  await requireStaff();
  if (!(await getPatient(id))) return { error: "No encontramos esa ficha." };
  await setQuickNote(id, str(fd, "quickNote", 1000));
  revalidatePath(`/panel/pacientes/${id}`);
  return { ok: "Guardada." };
}

export async function attendBookingAction(bookingId: string) {
  const user = await requireStaff();
  const b = await getBooking(bookingId);
  if (!b || b.kind !== "paciente" || (user.kind === "pro" && b.professionalId !== user.id)) return;
  if (b.status !== "atendida") await updateBooking(b.id, { status: "atendida" });
  const pid = (await bookingPatientIds([b.id]))[b.id] || (await patientFor({ name: b.name, phone: b.phone, email: b.email })).id;
  await setBookingPatient(b.id, pid);
  const plan = (await plansOfPatient(pid)).find(pl => planActive(pl) && pl.treatmentId === b.treatmentId);
  if (plan && !(await planSessionForBooking(b.id))) await addPlanSession(plan.id, { date: b.date, bookingId: b.id, professionalId: b.professionalId, createdBy: "Atención" });
  await syncBookingEvent(b.id);
  revalidatePath("/panel");
  redirect(`/panel/pacientes/${pid}?cita=${b.id}`);
}

/* Pagos */
export async function addPaymentAction(patientId: string, _: unknown, fd: FormData): Promise<Result> {
  const user = await requireStaff();
  if (!(await getPatient(patientId))) return { error: "No encontramos esa ficha." };
  const amount = Math.round(Number(String(fd.get("amount") || "").replace(/\D/g, "")));
  const method = str(fd, "method", 20);
  const date = str(fd, "date", 10) || todayCL();
  const concept = str(fd, "concept", 160);
  const bookingId = str(fd, "bookingId", 60);
  const planId = str(fd, "planId", 60);
  if (!(amount > 0)) return { error: "Escribe el monto." };
  if (!METHODS[method] || method === "mercadopago") return { error: "Elige el medio de pago." };
  if (!isValidDate(date)) return { error: "Revisa la fecha." };
  if (!concept) return { error: "Escribe qué se pagó." };
  const b = bookingId ? await getBooking(bookingId) : null;
  const pro = (await getProfessional(str(fd, "professionalId", 60))) || (b?.professionalId ? await getProfessional(b.professionalId) : null);
  const pay = await insertPayment({ patientId, bookingId: b?.id || "", professionalId: pro?.id || "", concept, amount, method, date, planId, createdBy: user.name });
  revalidatePath(`/panel/pacientes/${patientId}`);
  revalidatePath("/panel/ventas");
  return { ok: `Pago anotado: ${clp(amount)} (comprobante ${pay.receipt}).` };
}

export async function voidPaymentAction(paymentId: string, patientId: string) {
  const user = await requireStaff();
  if (user.kind !== "admin") return;
  await voidPayment(paymentId, user.name);
  revalidatePath(`/panel/pacientes/${patientId}`);
  revalidatePath("/panel/ventas");
}

/* Presupuestos */
async function readItems(fd: FormData): Promise<QuoteItem[]> {
  try {
    const raw = JSON.parse(String(fd.get("items") || "[]")) as QuoteItem[];
    const out: QuoteItem[] = [];
    for (const i of raw.slice(0, 40)) {
      const tid = String(i.treatmentId || "").slice(0, 60);
      const name = String(i.name || (tid ? (await getTreatment(tid))?.name : "") || "").trim().slice(0, 120);
      if (!name) continue;
      out.push({
        treatmentId: tid,
        name,
        qty: Math.min(99, Math.max(1, Math.round(Number(i.qty) || 1))),
        price: Math.max(0, Math.round(Number(i.price) || 0)),
      });
    }
    return out;
  } catch { return []; }
}

export async function createQuoteAction(_: unknown, fd: FormData): Promise<Result & { id?: string; send?: string }> {
  const user = await requireStaff();
  const patient = await getPatient(str(fd, "patientId", 60));
  if (!patient) return { error: "Elige un paciente registrado (o créalo primero en Pacientes)." };
  const items = await readItems(fd);
  if (!items.length) return { error: "Agrega al menos un tratamiento." };
  const date = str(fd, "date", 10);
  const q = await createQuote({
    patientId: patient.id, date: isValidDate(date) ? date : todayCL(),
    validDays: Math.min(365, Math.max(1, Number(fd.get("validDays")) || 30)), items, note: str(fd, "note", 1000), createdBy: user.name,
  });
  const send = str(fd, "send", 20);
  revalidatePath("/panel/presupuestos");
  if (send === "correo") {
    const r = await sendQuoteEmail(q.id, user.name);
    return r.error ? { ...r, id: q.id } : { ok: r.ok, id: q.id };
  }
  return { ok: `Presupuesto N° ${q.number} guardado.`, id: q.id, send };
}

async function quoteText(id: string) {
  const q = (await getQuote(id))!;
  const p = (await getPatient(q.patientId))!;
  const link = `${baseUrl()}/presupuesto/${q.token}`;
  return { q, p, link, msg: `Hola ${p.firstName}, te enviamos tu presupuesto de Magnolia Derm por ${clp(q.total)}. Puedes verlo aquí: ${link}` };
}

export async function quoteWhatsappAction(id: string): Promise<{ url?: string; error?: string }> {
  const user = await requireStaff();
  if (!(await getQuote(id))) return { error: "No encontramos ese presupuesto." };
  const { p, msg } = await quoteText(id);
  let digits = p.phone.replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) digits = `56${digits}`;
  await markQuoteSent(id, user.name);
  revalidatePath("/panel/presupuestos");
  return { url: `https://wa.me/${digits.length >= 10 ? digits : ""}?text=${encodeURIComponent(msg)}` };
}

async function sendQuoteEmail(id: string, by: string): Promise<Result> {
  const { q, p, link } = await quoteText(id);
  if (!p.email) return { error: "El paciente no tiene correo en su ficha." };
  if (!emailReady()) return { error: "El correo aún no está configurado (faltan RESEND_API_KEY y EMAIL_FROM). Envíalo por WhatsApp." };
  const rows = q.items.map(i => `<tr><td style="padding:6px 0">${esc(i.name)}${i.qty > 1 ? ` × ${i.qty}` : ""}</td><td style="text-align:right">${clp(i.qty * i.price)}</td></tr>`).join("");
  try {
    await sendEmail({
      to: p.email,
      subject: `Tu presupuesto Magnolia Derm N° ${q.number}`,
      html: `<p>Hola ${esc(p.firstName)},</p><p>Te enviamos el presupuesto de tu plan de tratamiento.</p>
        <table style="width:100%;max-width:480px;border-collapse:collapse">${rows}<tr><td style="border-top:1px solid #ccc;padding-top:6px"><b>Total</b></td><td style="border-top:1px solid #ccc;text-align:right"><b>${clp(q.total)}</b></td></tr></table>
        ${q.note ? `<p>${esc(q.note)}</p>` : ""}<p>Válido hasta el ${formatDateLong(addDays(q.date, q.validDays)).toLowerCase()}.</p>
        <p><a href="${link}">Ver y aceptar el presupuesto</a></p><p>Magnolia Derm</p>`,
      text: `Hola ${p.firstName}, te enviamos tu presupuesto Magnolia Derm N° ${q.number} por ${clp(q.total)}. Míralo aquí: ${link}`,
      idempotencyKey: `quote-${q.id}-${Date.now()}`,
    });
  } catch (e) {
    console.error("Correo de presupuesto falló", (e as Error).message);
    return { error: "No se pudo enviar el correo. Intenta de nuevo o envíalo por WhatsApp." };
  }
  await markQuoteSent(id, by);
  revalidatePath("/panel/presupuestos");
  return { ok: `Presupuesto N° ${q.number} enviado a ${p.email}.` };
}

export async function quoteEmailAction(id: string): Promise<Result> {
  const user = await requireStaff();
  if (!(await getQuote(id))) return { error: "No encontramos ese presupuesto." };
  return sendQuoteEmail(id, user.name);
}

export async function setQuoteStatusAction(id: string, status: string) {
  await requireStaff();
  if (!["enviado", "aceptado", "rechazado"].includes(status) || !(await getQuote(id))) return;
  await setQuoteStatus(id, status as QuoteStatus);
  revalidatePath("/panel/presupuestos");
}

export async function acceptQuotePublic(token: string) {
  const q = await getQuoteByToken(token);
  if (!q || q.status === "aceptado") return;
  if (addDays(q.date, q.validDays) < todayCL()) return;
  await setQuoteStatus(q.id, "aceptado");
  revalidatePath(`/presupuesto/${token}`);
  revalidatePath("/panel/presupuestos");
}

/* Planes de sesiones */
export async function createPlanAction(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireStaff();
  const patient = await getPatient(str(fd, "patientId", 60));
  if (!patient) return { error: "Elige un paciente registrado." };
  const t = await getTreatment(str(fd, "treatmentId", 60));
  const sessions = Math.round(Number(fd.get("sessions")));
  const price = Math.round(Number(String(fd.get("price") || "").replace(/\D/g, "")));
  const start = str(fd, "startDate", 10) || todayCL();
  const months = Math.min(36, Math.max(1, Number(fd.get("months")) || 3));
  if (!t) return { error: "Elige el tratamiento." };
  if (!(sessions >= 2 && sessions <= 50)) return { error: "Un plan tiene entre 2 y 50 sesiones." };
  if (!(price >= 0)) return { error: "Revisa el precio." };
  if (!isValidDate(start)) return { error: "Revisa la fecha de inicio." };
  const end = new Date(start + "T12:00:00Z"); end.setUTCMonth(end.getUTCMonth() + months);
  const name = str(fd, "name", 120) || `${sessions} sesiones ${t.name}`;
  const plan = await createPlan({ patientId: patient.id, treatmentId: t.id, name, sessions, price, startDate: start, endDate: end.toISOString().slice(0, 10), createdBy: user.name });
  const paid = Math.round(Number(String(fd.get("paid") || "").replace(/\D/g, "")));
  const method = str(fd, "method", 20);
  if (paid > 0 && METHODS[method] && method !== "mercadopago") {
    await insertPayment({ patientId: patient.id, bookingId: "", professionalId: str(fd, "professionalId", 60), concept: `Plan: ${name}`, amount: paid, method, date: start, planId: plan.id, createdBy: user.name });
  }
  revalidatePath("/panel/planes");
  revalidatePath(`/panel/pacientes/${patient.id}`);
  revalidatePath("/panel/ventas");
  return { ok: `Plan creado: ${name}.` };
}

export async function usePlanSessionAction(planId: string, fd: FormData) {
  const user = await requireStaff();
  const plan = await getPlan(planId);
  if (!plan || plan.closedAt || plan.used >= plan.sessions) return;
  const date = String(fd.get("date") || "");
  await addPlanSession(planId, { date: isValidDate(date) ? date : todayCL(), bookingId: "", professionalId: String(fd.get("professionalId") || ""), createdBy: user.name });
  revalidatePath("/panel/planes");
  revalidatePath(`/panel/pacientes/${plan.patientId}`);
}

export async function undoPlanSessionAction(planId: string) {
  await requireStaff();
  const plan = await getPlan(planId);
  if (!plan) return;
  await removeLastPlanSession(planId);
  revalidatePath("/panel/planes");
  revalidatePath(`/panel/pacientes/${plan.patientId}`);
}

export async function closePlanAction(planId: string) {
  await requireStaff();
  const plan = await getPlan(planId);
  if (!plan) return;
  await closePlan(planId);
  revalidatePath("/panel/planes");
  revalidatePath(`/panel/pacientes/${plan.patientId}`);
}

export async function addNoteAction(patientId: string, _: unknown, fd: FormData): Promise<Result> {
  let user;
  try { user = await requireClinician(); } catch (e) { return { error: (e as Error).message }; }
  if (!(await getPatient(patientId))) return { error: "No encontramos esa ficha." };
  const motive = str(fd, "motive", 200);
  const raw = str(fd, "text", 8000);
  const text = motive ? `Tratamiento / motivo: ${motive}\n${raw}`.trim() : raw;
  if (text.length < 3) return { error: "Escribe las observaciones de la sesión." };
  await addClinicalNote({ patientId, bookingId: str(fd, "bookingId", 60), professionalId: user.id, professionalName: user.name, text, amends: str(fd, "amends", 60) });
  await logClinicalAccess(user, patientId, "escribir");
  revalidatePath(`/panel/pacientes/${patientId}`);
  return { ok: "Sesión guardada." };
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

export async function controlRemindersAction(_: unknown): Promise<Result> {
  await requireAdmin();
  const { sendControlReminders } = await import("@/lib/controls");
  const r = await sendControlReminders();
  return { ok: !r.due ? "No hay controles en los próximos 3 días por avisar." : `Avisados ${r.sent} de ${r.due} pacientes con control en los próximos 3 días.${r.sent < r.due ? " Los demás no tienen la app ni correo: escríbeles por WhatsApp." : ""}` };
}

export async function importPatientsAction(rows: Record<string, string>[]): Promise<{ error?: string; created?: number; duplicates?: number; invalid?: number }> {
  await requireAdmin();
  if (!Array.isArray(rows) || rows.length > 500) return { error: "Se cargan de a 500 como máximo." };
  let invalid = 0;
  const clean = rows.flatMap(r => {
    const t = (k: string, max = 120) => String(r[k] || "").trim().slice(0, max);
    const firstName = t("firstName", 60);
    if (!firstName) { invalid++; return []; }
    const rut = t("rut", 20), email = t("email");
    const birthdate = t("birthdate", 10);
    return [{
      firstName, lastName1: t("lastName1", 60), lastName2: t("lastName2", 60), rut: rut && rutValid(rut) ? rut : "", phone: t("phone", 30),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "", birthdate: isValidDate(birthdate) ? birthdate : "",
      gender: ["Femenino", "Masculino", "Otro"].includes(t("gender")) ? t("gender") : "", address: t("address", 160), comuna: t("comuna", 60), prevision: t("prevision", 60),
    }];
  });
  const r = await importPatients(clean);
  revalidatePath("/panel/pacientes");
  return { ...r, invalid };
}

export async function quickLinkAction(patientId: string): Promise<{ error?: string; url?: string; wa?: string }> {
  await requireStaff();
  const p = await getPatient(patientId);
  if (!p) return { error: "No encontramos esa ficha." };
  const { quickToken } = await import("@/lib/records");
  const url = `${baseUrl()}/mi-hora/${await quickToken(p.id)}`;
  let d = p.phone.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  const msg = `Hola ${p.firstName}, aquí puedes agendar tu próxima sesión en Magnolia Derm en un minuto: ${url}`;
  return { url, wa: `https://wa.me/${d.length >= 10 ? d : ""}?text=${encodeURIComponent(msg)}` };
}
