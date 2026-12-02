"use server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canManageChair, checkPassword, checkProfessionalPassword, endSession, passwordConfigured, requireAdmin, requireStaff, setProfessionalPassword, startSession } from "@/lib/auth";
import { CATS, ROOM_LABEL, normalizeRoom, type RoomType } from "@/lib/catalog";
import { baseUrl } from "@/lib/clinic";
import {
  clearProfessionalGoogleAuth, deleteBlock, deleteBooking, deleteCoupon, getBlock, getBooking, getCoupon, insertBlock, insertShiftRequest, getProfessional, getReplacement, getSettings, getTreatment, insertBooking, listProfessionals, listTreatments,
  saveCoupon, saveProfessional, saveSettings, saveTreatment, setProfessionalTreatments, subscriptionsForProfessional, uploadsDir, updateBooking, type BookingStatus, type Professional, type Settings,
} from "@/lib/db";
import { CHAIR_BLOCK, calendarBusyOn, pushChairBlock, removeBookingEvent, removeChairBlockEvent, syncBookingEvent } from "@/lib/agenda";
import { emailReady, sendEmail } from "@/lib/email";
import { simpleEmail } from "@/lib/emails/staff";
import { onBookingCancelled } from "@/lib/notify";
import { broadcast, pushReady, sendPush, sendTomorrowReminders } from "@/lib/push";
import { clearHits, clientIp, tooMany } from "@/lib/ratelimit";
import { assignFromPanel, closeReplacementFor } from "@/lib/replacements";
import { clashes, occupiedOn, overlaps, roomCapacity, shiftsOf } from "@/lib/slots";
import { syncCalendars } from "@/lib/sync";
import { formatDateLong, isValidDate, toHHMM, toMin } from "@/lib/time";
import { findPatientByRut, getPatient, patientFor, setBookingPatient } from "@/lib/records";
import { rutValid } from "@/lib/rut";

export async function login(_: unknown, fd: FormData): Promise<{ error: string }> {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16)
    return { error: "Falta SESSION_SECRET (mínimo 16 caracteres) en las variables del servidor." };
  const who = String(fd.get("who") || "admin");
  if (who === "admin" && !passwordConfigured()) return { error: "El panel aún no tiene contraseña: falta ADMIN_PASSWORD en las variables del servidor." };
  const key = `login:${await clientIp()}`;
  if (tooMany(key, 8, 15 * 60_000, false)) return { error: "Demasiados intentos. Espera 15 minutos e inténtalo de nuevo." };
  const pw = String(fd.get("password") || "");
  const ok = who === "admin" ? checkPassword(pw) : await checkProfessionalPassword(who, pw);
  if (!ok) {
    tooMany(key, 8, 15 * 60_000);
    await new Promise(r => setTimeout(r, 600));
    return { error: "Contraseña incorrecta." };
  }
  clearHits(key);
  await startSession(who === "admin" ? "admin" : `pro:${who}`);
  redirect("/panel");
}

export async function logout() {
  await endSession();
  redirect("/panel/login");
}

const STATUSES: BookingStatus[] = ["pendiente_pago", "pendiente_permiso", "confirmada", "en_espera", "atendiendose", "atendida", "no_asiste", "cancelada", "expirada"];

async function canTouch(id: string) {
  const user = await requireStaff();
  const b = await getBooking(id);
  return b && (user.kind === "admin" || b.professionalId === user.id) ? b : null;
}

export async function setBookingStatus(id: string, status: string) {
  const b = await canTouch(id);
  if (!STATUSES.includes(status as BookingStatus) || !b) return;
  await updateBooking(id, { status: status as BookingStatus });
  if (status === "cancelada" || status === "expirada" || status === "no_asiste") await closeReplacementFor(id);
  if (status === "cancelada" && (b.status === "confirmada" || b.status === "en_espera")) await onBookingCancelled(b);
  await syncBookingEvent(id);
  revalidatePath("/panel");
  revalidatePath("/panel/recuperar");
}

export async function removeBooking(id: string) {
  const b = await canTouch(id);
  if (!b) return;
  await removeBookingEvent(b);
  await closeReplacementFor(id);
  await deleteBooking(id);
  revalidatePath("/panel");
}

async function checkPanelSlotConflict(
  date: string,
  sMin: number,
  eMin: number,
  professionalId: string,
  room: RoomType = "sala",
  ignoreBookingId?: string,
): Promise<{ error: string; owner?: Professional } | null> {
  await syncCalendars();
  const [settings, cal, pros] = await Promise.all([
    getSettings(),
    calendarBusyOn(date),
    listProfessionals({ onlyActive: true }),
  ]);
  const { occupied, absent } = await occupiedOn(date, new Date().toISOString(), cal);
  const others = ignoreBookingId ? occupied.filter(o => o.id !== ignoreBookingId) : occupied;
  const cap = roomCapacity(room, settings);

  if (clashes(sMin, eMin, professionalId, others, cap, room)) {
    const overlapping = others.filter(o => sMin < toMin(o.end) && eMin > toMin(o.start));
    const proHit = overlapping.find(o => o.professionalId === professionalId || !o.professionalId);
    const roomHit = overlapping.find(o => (o.room || "sala") === room);
    const hit = proHit || roomHit;
    const roomName = ROOM_LABEL[room];
    return {
      error: hit
        ? proHit && proHit.professionalId === professionalId
          ? `Ese profesional ya tiene una cita en ese horario (${hit.start}–${hit.end}).`
          : `Ese horario ya está ocupado en ${roomName} (${hit.start}–${hit.end}).`
        : `Ese horario choca con otra cita o bloqueo en ${roomName}.`,
    };
  }

  // Respeta los turnos protegidos cuando todos los cupos del tipo de espacio están reservados por turnos protegidos
  const protectedOthers = pros.filter(q => q.id !== professionalId && q.protectedShift);
  const protectedHits: { q: Professional; hit: { s: number; e: number } }[] = [];
  for (const q of protectedOthers) {
    const qShifts = await shiftsOf(q, date, settings, cal);
    const hit = qShifts.find(sp => sMin < sp.e && eMin > sp.s && !overlaps(sMin, eMin, absent[q.id]));
    if (hit) protectedHits.push({ q, hit });
  }
  if (protectedHits.length >= cap) {
    const { q, hit } = protectedHits[0];
    return {
      error: `Ese horario pertenece al turno protegido de ${q.name} (${toHHMM(hit.s)}–${toHHMM(hit.e)}).`,
      owner: q,
    };
  }
  return null;
}

export async function moveBookingAction(
  id: string,
  date: string,
  start: string,
  end?: string,
): Promise<{ ok?: boolean; error?: string }> {
  const b = await canTouch(id);
  if (!b) return { error: "No tienes permiso para mover esta cita." };
  if (!isValidDate(date) || !/^\d{2}:\d{2}$/.test(start)) return { error: "Fecha u hora inválida." };
  const sMin = toMin(start);
  let duration = b.duration || Math.max(15, toMin(b.end) - toMin(b.start));
  if (end && /^\d{2}:\d{2}$/.test(end)) {
    const eMin = toMin(end);
    if (eMin - sMin < 15) return { error: "La cita debe durar al menos 15 minutos." };
    duration = eMin - sMin;
  }
  const eMin = sMin + duration;
  if (sMin < 0 || eMin > 24 * 60) return { error: "Horario fuera de rango." };
  const finalEnd = toHHMM(eMin);
  if (b.date === date && b.start === start && b.end === finalEnd) return { ok: true };

  const conflict = await checkPanelSlotConflict(date, sMin, eMin, b.professionalId, b.room, b.id);
  if (conflict) return { error: conflict.error };

  await updateBooking(id, { date, start, end: finalEnd, duration });
  await syncBookingEvent(id);
  revalidatePath("/panel");
  return { ok: true };
}

export async function lookupPatientByRutAction(rut: string): Promise<{
  id: string; firstName: string; lastName1: string; lastName2: string; phone: string; email: string; rut: string;
} | null> {
  await requireStaff();
  const clean = String(rut || "").trim();
  if (!clean || !rutValid(clean)) return null;
  const p = await findPatientByRut(clean);
  if (!p) return null;
  return {
    id: p.id, firstName: p.firstName, lastName1: p.lastName1, lastName2: p.lastName2,
    phone: p.phone, email: p.email, rut: p.rut,
  };
}

export type ManualBookingResult = {
  error?: string;
  ok?: string;
  canRequestPermission?: boolean;
  ownerName?: string;
  permUrl?: string;
  permText?: string;
};

export async function addManualBooking(_: unknown, fd: FormData): Promise<ManualBookingResult> {
  const user = await requireStaff();
  const t = await getTreatment(String(fd.get("treatment")));
  const date = String(fd.get("date") || ""), start = String(fd.get("start") || "");
  const rawEnd = String(fd.get("end") || "").trim();
  const parts = [fd.get("firstName"), fd.get("lastName1"), fd.get("lastName2")].map(v => String(v || "").trim()).filter(Boolean);
  const name = (String(fd.get("name") || "").trim() || parts.join(" ")).trim();
  const pro = await getProfessional(user.kind === "pro" ? user.id : String(fd.get("professional") || ""));
  const rut = String(fd.get("rut") || "").trim();
  const email = String(fd.get("email") || "").trim().slice(0, 120);
  if (!t) return { error: "Elige un tratamiento." };
  if (!name) return { error: "Escribe el nombre del paciente." };
  if (rut && !rutValid(rut)) return { error: "El RUT no es válido. Revisa el dígito verificador." };
  if (!isValidDate(date) || !/^\d{2}:\d{2}$/.test(start)) return { error: "Revisa la fecha y la hora." };
  const s = toMin(start);
  const customEnd = /^\d{2}:\d{2}$/.test(rawEnd) && toMin(rawEnd) > s ? toMin(rawEnd) : 0;
  const duration = customEnd ? customEnd - s : t.duration;
  const end = toHHMM(s + duration);

  const askPermission = fd.get("requestPermission") === "on" || fd.get("force") === "on";
  const conflict = await checkPanelSlotConflict(date, s, s + duration, pro?.id || "", t.room);
  let permissionOwner: Professional | null = null;

  if (conflict) {
    if (conflict.owner) {
      if (!askPermission) {
        return {
          error: conflict.error,
          canRequestPermission: true,
          ownerName: conflict.owner.name,
        };
      }
      permissionOwner = conflict.owner;
    } else if (!(user.kind === "admin" && fd.get("force") === "on")) {
      return {
        error: user.kind === "admin"
          ? `${conflict.error} Si igual quieres guardarla, marca “Agendar igual”.`
          : conflict.error,
      };
    }
  }

  const id = crypto.randomUUID();
  const status: BookingStatus = permissionOwner ? "pendiente_permiso" : "confirmada";
  await insertBooking({
    id, kind: "paciente", gcalEventId: "", treatmentId: t.id, treatmentName: t.name, price: t.price, deposit: 0, duration,
    date, start, end, name, phone: String(fd.get("phone") || "").trim(),
    email, note: String(fd.get("note") || "").trim(), status, paymentId: "", paymentStatus: "",
    source: "panel", createdAt: new Date().toISOString(), expiresAt: "",
    professionalId: pro?.id || "", professionalName: pro?.name || "",
    room: t.room,
  });
  const known = await getPatient(String(fd.get("patientId") || ""));
  const pat = known || await patientFor({ rut, name, phone: String(fd.get("phone") || "").trim(), email });
  await setBookingPatient(id, pat.id);

  if (permissionOwner) {
    const token = crypto.randomBytes(18).toString("base64url");
    const requesterName = user.name || pro?.name || "Recepción";
    await insertShiftRequest({
      token,
      bookingId: id,
      ownerId: permissionOwner.id,
      ownerName: permissionOwner.name,
      requesterName,
    });
    const permUrl = `${baseUrl()}/permiso/${token}`;
    const when = `${formatDateLong(date).toLowerCase()}, ${start}–${end}`;
    if (permissionOwner.email && emailReady()) {
      const m = simpleEmail({
        greeting: `Hola ${permissionOwner.name.split(" ")[0]}:`,
        paragraphs: [
          `${requesterName} pide permiso para agendar una hora en tu turno protegido.`,
          `${t.name} · ${name} · ${when}.`,
          "Puedes aprobarla o rechazarla en un toque:",
        ],
        buttons: [{ label: "Ver solicitud y responder", href: permUrl, primary: true }],
      });
      await sendEmail({
        to: permissionOwner.email,
        subject: `Solicitud de permiso de sillón (${when})`,
        ...m,
        idempotencyKey: `permiso-${token}`,
      }).catch(e => console.error("Correo de permiso de turno", permissionOwner!.id, (e as Error).message));
    }
    if (pushReady()) {
      for (const sub of await subscriptionsForProfessional(permissionOwner.id)) {
        await sendPush(sub, {
          title: `${requesterName} pide usar tu turno`,
          body: `${t.name} · ${when}`,
          url: `/permiso/${token}`,
          tag: `permiso-${token}`,
        });
      }
    }
    revalidatePath("/panel");
    const permText = `Hola ${permissionOwner.name.split(" ")[0]}, te pedí permiso para agendar a ${name} (${t.name}) en tu turno del ${when}. Puedes aprobar o rechazar aquí: ${permUrl}`;
    return {
      ok: `Cita agendada esperando permiso de ${permissionOwner.name}.`,
      ownerName: permissionOwner.name,
      permUrl,
      permText,
    };
  }

  await syncBookingEvent(id);
  revalidatePath("/panel");
  return { ok: `Reserva guardada: ${name}, ${start}.` };
}

export async function updateTreatment(id: string, fd: FormData) {
  await requireAdmin();
  const t = await getTreatment(id);
  if (!t) return;
  await saveTreatment({
    ...t,
    price: Math.max(0, Number(fd.get("price")) || 0),
    was: Math.max(0, Number(fd.get("was")) || 0),
    duration: Math.max(10, Number(fd.get("duration")) || t.duration),
    badge: String(fd.get("badge") || "").trim().slice(0, 30),
    room: normalizeRoom(fd.get("room"), t.cat),
    active: fd.get("active") === "on",
  });
  revalidatePath("/panel/tratamientos");
  revalidatePath("/reservar");
  revalidatePath("/");
}

export async function createTreatment(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const name = String(fd.get("name") || "").trim();
  const cat = String(fd.get("cat") || "");
  const price = Number(fd.get("price"));
  if (!name || !CATS[cat] || !(price > 0)) return { error: "Completa nombre, categoría y precio." };
  const slug = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const id = (await getTreatment(slug)) ? `${slug}-${crypto.randomUUID().slice(0, 4)}` : slug;
  const all = await listTreatments();
  await saveTreatment({
    id, name, cat, price, was: 0, fromPrice: false, badge: "", active: true, photo: "",
    room: normalizeRoom(fd.get("room"), cat),
    description: String(fd.get("description") || "").trim(),
    specs: String(fd.get("specs") || "").split(",").map(s => s.trim()).filter(Boolean),
    duration: Math.max(10, Number(fd.get("duration")) || 30),
    sort: Math.max(0, ...all.map(t => t.sort)) + 1,
  });
  revalidatePath("/panel/tratamientos");
  revalidatePath("/reservar");
  revalidatePath("/");
  return { ok: `${name} ya aparece en la web.` };
}

export async function sendRemindersNow(_: unknown): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const r = await sendTomorrowReminders();
  return { ok: r.bookings ? `Recordatorios enviados: ${r.emails} correos y ${r.sent} notificaciones para ${r.bookings} reservas de mañana.` : "No hay reservas de mañana pendientes de recordatorio." };
}

export async function sendBroadcast(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  if (!pushReady()) return { error: "Faltan las claves de notificaciones en .env.local." };
  const title = String(fd.get("title") || "").trim().slice(0, 60);
  const body = String(fd.get("body") || "").trim().slice(0, 180);
  const url = String(fd.get("url") || "/").trim();
  if (!title || !body) return { error: "Escribe un título y un mensaje." };
  if (!url.startsWith("/")) return { error: "El enlace debe ser una página de la web, por ejemplo /reservar/rino." };
  const r = await broadcast({ title, body, url, tag: `aviso-${Date.now()}` }); // cada aviso con su propia etiqueta: si no, reemplaza al anterior sin sonar
  return r.total ? { ok: `Aviso enviado a ${r.sent} de ${r.total} personas.` } : { error: "Todavía nadie aceptó recibir novedades." };
}

export async function updateSettings(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const s: Settings = { ...(await getSettings()) };
  const hours: Settings["hours"] = {};
  for (let d = 0; d < 7; d++) {
    const open = String(fd.get(`open-${d}`) || ""), close = String(fd.get(`close-${d}`) || "");
    if (fd.get(`on-${d}`) !== "on") { hours[String(d)] = null; continue; }
    if (!/^\d{2}:\d{2}$/.test(open) || !/^\d{2}:\d{2}$/.test(close) || toMin(close) <= toMin(open)) return { error: "Revisa los horarios: la hora de cierre debe ser después de la apertura." };
    hours[String(d)] = { open, close };
  }
  s.hours = hours;
  s.deposit = Math.max(0, Number(fd.get("deposit")) || 0);
  s.slotStep = [15, 20, 30, 60].includes(Number(fd.get("slotStep"))) ? Number(fd.get("slotStep")) : 30;
  s.daysAhead = Math.min(120, Math.max(1, Number(fd.get("daysAhead")) || 30));
  s.leadMinutes = Math.max(0, Number(fd.get("leadMinutes")) || 0);
  s.chairs = Math.min(10, Math.max(1, Number(fd.get("chairs")) || 2));
  s.pabellones = Math.min(5, Math.max(1, Number(fd.get("pabellones")) || 1));
  s.closedDates = String(fd.get("closedDates") || "").split(/[\s,]+/).filter(isValidDate).sort();
  if (fd.has("chairOpen")) {
    const chairOpen = String(fd.get("chairOpen") || s.chairOpen), chairClose = String(fd.get("chairClose") || s.chairClose);
    if (!/^\d{2}:\d{2}$/.test(chairOpen) || !/^\d{2}:\d{2}$/.test(chairClose) || toMin(chairClose) <= toMin(chairOpen)) return { error: "Revisa el horario de los espacios." };
    s.chairOpen = chairOpen; s.chairClose = chairClose;
  }
  if (fd.has("rentalPrice")) {
    s.rentalPrice = Math.max(0, Math.round(Number(fd.get("rentalPrice")) || 0));
    s.rentalMinHours = Math.min(12, Math.max(1, Number(fd.get("rentalMinHours")) || 1));
    s.rentalReleaseHours = Math.min(336, Math.max(0, Number(fd.get("rentalReleaseHours")) || 0));
    s.rentalDaysAhead = Math.min(120, Math.max(1, Number(fd.get("rentalDaysAhead")) || 30));
  }
  await saveSettings(s);
  revalidatePath("/", "layout");
  return { ok: "Configuración guardada." };
}

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
async function savePhoto(id: string, file: File, prefix = "pro"): Promise<{ name?: string; error?: string }> {
  const ext = PHOTO_TYPES[file.type];
  if (!ext) return { error: "La foto debe ser JPG, PNG o WEBP." };
  if (file.size > 5 * 1024 * 1024) return { error: "La foto pesa más de 5 MB. Prueba con una más liviana." };
  const name = `${prefix}-${id}-${Date.now()}.${ext}`;
  await fs.writeFile(path.join(uploadsDir(), name), Buffer.from(await file.arrayBuffer()));
  return { name };
}

function readHours(fd: FormData): Professional["hours"] | string {
  const hours: Professional["hours"] = {};
  for (let d = 0; d < 7; d++) {
    if (fd.get(`on-${d}`) !== "on") { hours[String(d)] = null; continue; }
    const open = String(fd.get(`open-${d}`) || ""), close = String(fd.get(`close-${d}`) || "");
    if (!/^\d{2}:\d{2}$/.test(open) || !/^\d{2}:\d{2}$/.test(close) || toMin(close) <= toMin(open)) return "Revisa los horarios: la salida debe ser después de la entrada.";
    hours[String(d)] = { open, close };
  }
  return hours;
}

export async function updateProfessional(id: string, _: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireAdmin();
  const p = await getProfessional(id);
  if (!p) return { error: "No encontramos a esta persona." };
  const hours = readHours(fd);
  if (typeof hours === "string") return { error: hours };
  const name = String(fd.get("name") || "").trim().slice(0, 60);
  if (!name) return { error: "Escribe el nombre." };
  let photo = p.photo;
  const file = fd.get("photo");
  if (file instanceof File && file.size > 0) {
    const saved = await savePhoto(p.id, file);
    if (saved.error) return { error: saved.error };
    photo = saved.name!;
  } else if (fd.get("removePhoto") === "on") photo = "";
  await saveProfessional({
    ...p, name, hours, photo,
    bio: String(fd.get("bio") || "").trim().slice(0, 1200),
    title: String(fd.get("title") || "").trim().slice(0, 80),
    active: fd.get("active") === "on",
    fillsGaps: fd.get("fillsGaps") === "on",
    protectedShift: fd.get("protectedShift") === "on",
    shiftsFromCalendar: fd.get("shiftsFromCalendar") === "on",
    email: String(fd.get("email") || "").trim().slice(0, 120),
    calendarId: String(fd.get("calendarId") || "").trim().slice(0, 200),
    closedDates: String(fd.get("closedDates") || "").split(/[\s,]+/).filter(isValidDate).sort(),
  });
  await setProfessionalTreatments(id, fd.getAll("treatments").map(String));
  const pw = String(fd.get("password") || "").trim();
  let extra = "";
  const canSetPw = user.kind === "admin" || user.id === id;
  if (!canSetPw) { /* se ignora */ }
  else if (fd.get("removePassword") === "on") { await setProfessionalPassword(id, ""); extra = " Se quitó su clave del panel."; }
  else if (pw) {
    if (pw.length < 8) return { error: "La clave del panel debe tener al menos 8 caracteres. Lo demás no se guardó." };
    await setProfessionalPassword(id, pw); extra = " Clave del panel actualizada.";
  }
  revalidatePath("/panel", "layout");
  revalidatePath("/", "layout");
  return { ok: "Guardado." + extra };
}

export async function createProfessional(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const name = String(fd.get("name") || "").trim().slice(0, 60);
  if (!name) return { error: "Escribe el nombre." };
  const slug = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "pro";
  const id = (await getProfessional(slug)) ? `${slug}-${crypto.randomUUID().slice(0, 4)}` : slug;
  const all = await listProfessionals();
  await saveProfessional({ id, name, title: "", hours: {}, closedDates: [], active: true, photo: "", bio: "", fillsGaps: false, email: "", calendarId: "", protectedShift: false, shiftsFromCalendar: false, sort: Math.max(0, ...all.map(p => p.sort)) + 1 });
  revalidatePath("/panel/profesionales");
  return { ok: `${name} agregado. Ahora define sus días y tratamientos.` };
}

/* Reemplazos */
export async function assignReplacement(replacementId: string, professionalId: string): Promise<{ error?: string }> {
  await requireAdmin();
  const error = await assignFromPanel(replacementId, professionalId);
  revalidatePath("/panel");
  return error ? { error } : {};
}

export async function dismissReplacement(replacementId: string) {
  await requireAdmin();
  const r = await getReplacement(replacementId);
  if (r) await closeReplacementFor(r.bookingId);
  revalidatePath("/panel");
}

export async function syncNow() {
  await requireStaff();
  await syncCalendars(true);
  revalidatePath("/panel", "layout");
}

/* Bloqueos de horario */
export async function addBlockAction(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireStaff();
  const whole = fd.get("chair") === "on" || fd.get("professional") === CHAIR_BLOCK;
  if (whole && !canManageChair(user)) return { error: "Solo recepción o la dirección del centro pueden bloquear todos los box." };
  const proId = whole ? CHAIR_BLOCK : user.kind === "pro" ? user.id : String(fd.get("professional") || "");
  if (!whole && !(await getProfessional(proId))) return { error: "Elige el profesional." };
  const date = String(fd.get("date") || ""), start = String(fd.get("start") || ""), end = String(fd.get("end") || "");
  const allDay = fd.get("allDay") === "on";
  if (!isValidDate(date)) return { error: "Revisa la fecha." };
  const s = allDay ? "00:00" : start, e = allDay ? "23:59" : end;
  if (!/^\d{2}:\d{2}$/.test(s) || !/^\d{2}:\d{2}$/.test(e) || toMin(e) <= toMin(s)) return { error: "La hora de término debe ser después del inicio." };
  const block = { id: crypto.randomUUID(), professionalId: proId, date, start: s, end: e, note: String(fd.get("note") || "").trim().slice(0, 80), createdBy: user.name };
  await insertBlock(block);
  if (whole) await pushChairBlock(block);
  const clash = (await occupiedOn(date)).occupied.filter(o => (whole ? o.professionalId !== "" : o.professionalId === proId) && toMin(o.start) < toMin(e) && toMin(o.end) > toMin(s)).length;
  await syncCalendars(true);
  revalidatePath("/panel", "layout");
  if (whole) return { ok: clash ? `Sillón ocupado. Ojo: había ${clash} ${clash === 1 ? "reserva" : "reservas"} en ese rato; revísalas en la agenda para reagendar.` : "Sillón ocupado: en ese rato nadie puede reservar ni arrendar." };
  return { ok: clash ? `Horario bloqueado. Ojo: tenías ${clash} ${clash === 1 ? "cita" : "citas"} en ese rato; se pidió reemplazo o hay que reagendar.` : "Horario bloqueado. Ya no se ofrece en la web." };
}

export async function removeBlockAction(id: string) {
  const user = await requireStaff();
  const b = await getBlock(id);
  if (!b) return;
  if (b.professionalId === CHAIR_BLOCK ? !canManageChair(user) : user.kind === "pro" && b.professionalId !== user.id) return;
  await deleteBlock(id);
  await removeChairBlockEvent(b);
  revalidatePath("/panel", "layout");
}

export async function changeOwnPasswordAction(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireStaff();
  if (user.kind !== "pro") return { error: "Esta opción es para profesionales." };
  const current = String(fd.get("current") || ""), next = String(fd.get("next") || "").trim();
  if (!(await checkProfessionalPassword(user.id, current))) return { error: "La clave actual no es correcta." };
  if (next.length < 8) return { error: "La clave nueva debe tener al menos 8 caracteres." };
  if (next !== String(fd.get("repeat") || "").trim()) return { error: "Las claves nuevas no coinciden." };
  await setProfessionalPassword(user.id, next);
  return { ok: "Clave cambiada." };
}

export async function disconnectGoogleAction() {
  const user = await requireStaff();
  if (user.kind !== "pro") return;
  await clearProfessionalGoogleAuth(user.id);
  revalidatePath("/panel/mi-cuenta");
}

export async function setTreatmentPhoto(id: string, fd: FormData): Promise<{ error?: string; photo?: string }> {
  await requireAdmin();
  const t = await getTreatment(id);
  if (!t) return { error: "No encontramos ese tratamiento." };
  let photo = "";
  const file = fd.get("photo");
  if (fd.get("remove") !== "1") {
    if (!(file instanceof File) || file.size === 0) return { error: "Elige una foto." };
    const saved = await savePhoto(t.id, file, "tr");
    if (saved.error) return { error: saved.error };
    photo = saved.name!;
  }
  await saveTreatment({ ...t, photo });
  revalidatePath("/panel/tratamientos");
  revalidatePath("/");
  return { photo };
}

export async function saveCouponAction(_: unknown, fd: FormData): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const code = String(fd.get("code") || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
  const percent = Number(fd.get("percent") || 0);
  const maxUses = Number(fd.get("maxUses") || 0);
  const note = String(fd.get("note") || "").trim();
  if (code.length < 3) return { error: "El código debe tener al menos 3 letras o números." };
  if (!(percent >= 1 && percent <= 100)) return { error: "El porcentaje debe estar entre 1 y 100." };
  await saveCoupon({ code, percent, active: true, maxUses: Number.isFinite(maxUses) ? maxUses : 0, note });
  revalidatePath("/panel/tratamientos");
  return { ok: `Código ${code} (${percent}%) guardado.` };
}

export async function toggleCouponAction(code: string, active: boolean) {
  await requireAdmin();
  const c = await getCoupon(code);
  if (!c) return;
  await saveCoupon({ code: c.code, percent: c.percent, active, maxUses: c.maxUses, note: c.note });
  revalidatePath("/panel/tratamientos");
}

export async function deleteCouponAction(code: string) {
  await requireAdmin();
  await deleteCoupon(code);
  revalidatePath("/panel/tratamientos");
}
