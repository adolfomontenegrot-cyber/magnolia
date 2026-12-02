"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { addBlockAction, addManualBooking, lookupPatientByRutAction, moveBookingAction, removeBlockAction, setBookingStatus } from "@/app/panel/actions";
import { BookingActions } from "@/components/PanelAgenda";
import { ROOM_LABEL, ROOM_SHORT, STATUS_LABEL, type RoomType } from "@/lib/catalog";
import { keepOnError } from "@/lib/keep-form";
import { onRutInput, rutValid } from "@/lib/rut";
import { clp } from "@/lib/time";

export type CalBooking = {
  id: string;
  date: string;
  start: string;
  end: string;
  name: string;
  rut: string;
  phone: string;
  email: string;
  treatmentName: string;
  professionalName: string;
  price: number;
  deposit: number;
  note: string;
  source: string;
  status: string;
  kind: string;
  room: RoomType;
  canAttend: boolean;
  patientId?: string;
};

export type CalBlock = {
  id?: string;
  canRemove?: boolean;
  date: string;
  start: string;
  end: string;
  label: string;
  who: string;
};

export type CalPrefill = {
  id: string;
  firstName: string;
  lastName1: string;
  lastName2: string;
  phone: string;
  email: string;
  rut: string;
};

export type CalSpan = { s: number; e: number };

export type CalDayData = {
  date: string;
  label: string;     // "Viernes 27/11"
  short: string;     // "Vie 27"
  dayNum: number;
  inMonth?: boolean;
  shifts: CalSpan[]; // tramos en minutos en los que hay turno abierto
  blocks: CalBlock[];
  bookings: CalBooking[];
};

export type CalTreatment = { id: string; name: string; price: number; duration: number; room: RoomType };
export type CalPro = { id: string; name: string };

const START_MIN = 8 * 60 + 30; // 08:30
const END_MIN = 21 * 60;       // 21:00
const STEP = 30;
const SLOT_H = 40;

const SLOTS: number[] = [];
for (let m = START_MIN; m < END_MIN; m += STEP) SLOTS.push(m);

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function inShifts(min: number, shifts: CalSpan[]) {
  return shifts.some(sp => min >= sp.s && min + STEP <= sp.e);
}

function addDaysStr(iso: string, delta: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function addMonthsStr(iso: string, delta: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 10);
}

const SOURCE_LABEL: Record<string, string> = {
  web: "Web Magnolia Derm",
  arriendo: "Arriendo",
  rapida: "Agendamiento rápido",
  panel: "Panel",
};

function CreateSlotModal({
  initialDate,
  initialStart,
  treatments,
  professionals,
  defaultPro,
  isPro,
  currentProName,
  canChair,
  prefill,
  defaultTreatment,
  onClose,
}: {
  initialDate: string;
  initialStart: string;
  treatments: CalTreatment[];
  professionals: CalPro[];
  defaultPro: string;
  isPro: boolean;
  currentProName: string;
  canChair: boolean;
  prefill?: CalPrefill | null;
  defaultTreatment?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"cita" | "bloquear">("cita");
  const [date, setDate] = useState(initialDate);
  const [start, setStart] = useState(initialStart);
  const [treatmentId, setTreatmentId] = useState(treatments.some(t => t.id === defaultTreatment) ? defaultTreatment! : treatments[0]?.id || "");
  const selectedT = treatments.find(t => t.id === treatmentId) || treatments[0];
  const [end, setEnd] = useState(() => toHHMM(toMin(initialStart) + (selectedT?.duration || 30)));
  const [proId, setProId] = useState(defaultPro || professionals[0]?.id || "");

  // Datos del paciente (con autocompletado por RUT)
  const [patientId, setPatientId] = useState(prefill?.id || "");
  const [rut, setRut] = useState(prefill?.rut || "");
  const [firstName, setFirstName] = useState(prefill?.firstName || "");
  const [lastName1, setLastName1] = useState(prefill?.lastName1 || "");
  const [lastName2, setLastName2] = useState(prefill?.lastName2 || "");
  const [phone, setPhone] = useState(prefill?.phone || "");
  const [email, setEmail] = useState(prefill?.email || "");
  const [foundLabel, setFoundLabel] = useState(prefill ? `Paciente: ${[prefill.firstName, prefill.lastName1, prefill.lastName2].filter(Boolean).join(" ")}` : "");
  const [lookingUp, startLookup] = useTransition();

  // Bloqueo
  const [chair, setChair] = useState(false);

  const [bookState, bookAction, bookPending] = useActionState(addManualBooking, {});
  const [blockState, blockAction, blockPending] = useActionState(addBlockAction, {});
  const [copiedPerm, setCopiedPerm] = useState(false);

  useEffect(() => {
    if ((bookState?.ok && !bookState?.permUrl) || blockState?.ok) {
      router.refresh();
      onClose();
    } else if (bookState?.permUrl) {
      router.refresh();
    }
  }, [bookState?.ok, bookState?.permUrl, blockState?.ok, router, onClose]);

  const recalcEnd = (nextStart: string, nextTid: string) => {
    const tr = treatments.find(t => t.id === nextTid) || treatments[0];
    if (/^\d{2}:\d{2}$/.test(nextStart)) setEnd(toHHMM(toMin(nextStart) + (tr?.duration || 30)));
  };

  const clearPatient = () => {
    setPatientId(""); setRut(""); setFirstName(""); setLastName1(""); setLastName2(""); setPhone(""); setEmail(""); setFoundLabel("");
  };

  const handleRutChange = (val: string) => {
    setRut(val);
    setFoundLabel("");
    if (patientId) setPatientId("");
    if (rutValid(val)) {
      startLookup(async () => {
        const hit = await lookupPatientByRutAction(val);
        if (hit) {
          setPatientId(hit.id);
          setFirstName(hit.firstName);
          setLastName1(hit.lastName1);
          setLastName2(hit.lastName2);
          setPhone(hit.phone);
          setEmail(hit.email);
          setFoundLabel(`Paciente encontrado: ${[hit.firstName, hit.lastName1, hit.lastName2].filter(Boolean).join(" ")}`);
        }
      });
    }
  };

  return (
    <div
      className="cf-modal-bg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cm-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => { if (e.key === "Escape") onClose(); }}
    >
      <div className="cf-modal cm-modal">
        <div className="cf-modal-head">
          <div className="cm-head-left">
            <h2 id="cm-title">{mode === "cita" ? "Crear cita" : "Bloquear horario"}</h2>
            <input
              className="input cm-head-date"
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              aria-label="Fecha"
            />
          </div>
          <button type="button" className="cf-modal-close" onClick={onClose} aria-label="Cerrar">×</button>
        </div>

        <div className="cf-modal-body">
          {mode === "cita" ? (
            <form onSubmit={keepOnError(bookAction)} className="cm-form">
              <input type="hidden" name="date" value={date} />
              {patientId && <input type="hidden" name="patientId" value={patientId} />}
              {isPro && <input type="hidden" name="professional" value={defaultPro} />}

              <div className="cm-grid">
                <div className="cm-col">
                  <div className="field">
                    <div className="cm-lbl-row">
                      <label htmlFor="cm-rut">RUT</label>
                      {(rut || firstName) && (
                        <button type="button" className="linkbtn" onClick={clearPatient} title="Limpiar datos del paciente">Limpiar</button>
                      )}
                    </div>
                    <input
                      className="input"
                      id="cm-rut"
                      name="rut"
                      value={rut}
                      onInput={e => { onRutInput(e); handleRutChange(e.currentTarget.value); }}
                      placeholder="12.345.678-9"
                      autoFocus
                    />
                    {lookingUp && <small className="muted">Buscando paciente…</small>}
                    {foundLabel && <small className="cm-found">{foundLabel}</small>}
                  </div>

                  <div className="field">
                    <label htmlFor="cm-fn">Nombre</label>
                    <input className="input" id="cm-fn" name="firstName" required value={firstName} onChange={e => setFirstName(e.target.value)} placeholder="Nombre" />
                  </div>
                  <div className="field">
                    <label htmlFor="cm-ln1">Primer apellido</label>
                    <input className="input" id="cm-ln1" name="lastName1" value={lastName1} onChange={e => setLastName1(e.target.value)} placeholder="Primer apellido" />
                  </div>
                  <div className="field">
                    <label htmlFor="cm-ln2">Segundo apellido</label>
                    <input className="input" id="cm-ln2" name="lastName2" value={lastName2} onChange={e => setLastName2(e.target.value)} placeholder="Segundo apellido (opcional)" />
                  </div>
                  <div className="field">
                    <label htmlFor="cm-tel">Teléfono</label>
                    <input className="input" id="cm-tel" name="phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+56 9 …" />
                  </div>
                  <div className="field">
                    <label htmlFor="cm-em">Correo</label>
                    <input className="input" id="cm-em" name="email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="opcional" />
                  </div>
                </div>

                <div className="cm-col">
                  <div className="cm-two">
                    <div className="field">
                      <label htmlFor="cm-s">Inicio</label>
                      <input
                        className="input"
                        id="cm-s"
                        name="start"
                        type="time"
                        step={900}
                        required
                        value={start}
                        onChange={e => { setStart(e.target.value); recalcEnd(e.target.value, treatmentId); }}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cm-e">Fin</label>
                      <input className="input" id="cm-e" name="end" type="time" step={900} required value={end} onChange={e => setEnd(e.target.value)} />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="cm-tr">Servicio</label>
                    <select
                      className="select"
                      id="cm-tr"
                      name="treatment"
                      required
                      value={treatmentId}
                      onChange={e => { setTreatmentId(e.target.value); recalcEnd(start, e.target.value); }}
                    >
                      {treatments.map(t => (
                        <option key={t.id} value={t.id}>{t.name} · {ROOM_SHORT[t.room]} ({t.duration} min · {clp(t.price)})</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="cm-pro">Agenda</label>
                    {isPro ? (
                      <input className="input" id="cm-pro" value={currentProName} readOnly style={{ background: "var(--bg)" }} />
                    ) : (
                      <select className="select" id="cm-pro" name="professional" value={proId} onChange={e => setProId(e.target.value)}>
                        {professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="cm-note">Comentario</label>
                    <textarea className="input" id="cm-note" name="note" rows={4} placeholder="Ej: paciente referido, llegó por Instagram…" />
                  </div>

                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                    <input type="checkbox" name="force" /> Agendar igual (si es turno protegido, pedirá permiso)
                  </label>
                </div>
              </div>

              {bookState?.permUrl ? (
                <div style={{ marginTop: 12, padding: 14, borderRadius: 6, background: "var(--sand-soft)", display: "grid", gap: 10 }}>
                  <div style={{ fontSize: 14 }}>
                    <strong>{bookState.ok}</strong>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                      Le enviamos aviso automático. También puedes mandarle el link directo por WhatsApp para que apruebe o rechace en 1 toque:
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <a
                      className="btn btn-primary btn-sm"
                      href={`https://wa.me/?text=${encodeURIComponent(bookState.permText || bookState.permUrl)}`}
                      target="_blank"
                      rel="noopener"
                    >
                      Enviar por WhatsApp
                    </a>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(bookState.permUrl!);
                        setCopiedPerm(true);
                      }}
                    >
                      {copiedPerm ? "Link copiado ✓" : "Copiar link"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Listo</button>
                  </div>
                </div>
              ) : (
                <>
                  {bookState?.error && (
                    <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                      <p className="msg err" role="status" style={{ margin: 0 }}>{bookState.error}</p>
                      {bookState.canRequestPermission && (
                        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, background: "var(--sand-soft)", padding: "8px 10px", borderRadius: 4 }}>
                          <input type="checkbox" name="requestPermission" defaultChecked />
                          <span><b>Pedir permiso a {bookState.ownerName}</b> y agendar en espera de aprobación</span>
                        </label>
                      )}
                    </div>
                  )}

                  <div className="cm-foot">
                    <button type="button" className="btn btn-ghost" onClick={() => setMode("bloquear")}>🔒 Bloquear</button>
                    <button type="submit" className="btn btn-primary" disabled={bookPending}>
                      {bookPending ? "Guardando…" : bookState?.canRequestPermission ? "Pedir permiso y agendar" : "Reservar"}
                    </button>
                  </div>
                </>
              )}
            </form>
          ) : (
            <form onSubmit={keepOnError(blockAction)} className="cm-form">
              <input type="hidden" name="date" value={date} />
              <div style={{ display: "grid", gap: 14 }}>
                {canChair && (
                  <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
                    <input type="checkbox" name="chair" checked={chair} onChange={e => setChair(e.target.checked)} style={{ marginTop: 3 }} />
                    <span><b>Todo el sillón</b> <span className="muted" style={{ fontSize: 13 }}>(nadie puede reservar ni arrendar en ese rato)</span></span>
                  </label>
                )}
                {!chair && !isPro && (
                  <div className="field">
                    <label htmlFor="cm-bpro">Profesional</label>
                    <select className="select" id="cm-bpro" name="professional" value={proId} onChange={e => setProId(e.target.value)}>
                      {professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                )}
                <div className="cm-two">
                  <div className="field">
                    <label htmlFor="cm-bs">Desde</label>
                    <input className="input" id="cm-bs" name="start" type="time" step={900} required value={start} onChange={e => setStart(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="cm-be">Hasta</label>
                    <input className="input" id="cm-be" name="end" type="time" step={900} required value={end} onChange={e => setEnd(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cm-bn">Motivo (opcional)</label>
                  <input className="input" id="cm-bn" name="note" placeholder="Ej: almuerzo, trámite, reunión" />
                </div>
              </div>

              {blockState?.error && <p className="msg err" role="status" style={{ margin: "10px 0 0" }}>{blockState.error}</p>}

              <div className="cm-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setMode("cita")}>← Volver a crear cita</button>
                <button type="submit" className="btn btn-primary" disabled={blockPending}>{blockPending ? "Bloqueando…" : chair ? "Marcar sillón ocupado" : "Bloquear horario"}</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

const QUICK_STATUSES = ["confirmada", "en_espera", "atendiendose", "atendida", "no_asiste", "cancelada"] as const;

function waHref(phone: string, text: string): string {
  let d = phone.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  return d.length >= 10 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : "";
}

function BookingDetailModal({ booking, onClose }: { booking: CalBooking; onClose: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState(booking.status);
  const [savingStatus, startStatus] = useTransition();

  const changeQuickStatus = (next: string) => {
    if (next === status) return;
    setStatus(next);
    startStatus(async () => {
      await setBookingStatus(booking.id, next);
      router.refresh();
    });
  };

  const waDirect = booking.phone
    ? waHref(booking.phone, `Hola ${booking.name.split(" ")[0]}, te escribimos de Magnolia Derm por tu hora de ${booking.treatmentName} el ${booking.date.split("-").reverse().join("-")} a las ${booking.start}.`)
    : "";

  return (
    <div
      className="cf-modal-bg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bd-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => { if (e.key === "Escape") onClose(); }}
    >
      <div className="cf-modal cm-detail-modal">
        <div className="cf-modal-head">
          <div>
            <h2 id="bd-title">{booking.name}</h2>
            <small className="muted">{booking.date.split("-").reverse().join("-")} · {booking.start}–{booking.end}</small>
          </div>
          <button type="button" className="cf-modal-close" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        <div className="cf-modal-body" style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className={`pill ${status}`}>{STATUS_LABEL[status] || status}</span>
            <span className={`pill room-${booking.room}`}>{ROOM_LABEL[booking.room]}</span>
            <span className="pill atendida">{SOURCE_LABEL[booking.source] || booking.source}</span>
          </div>

          <div>
            <div className="muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", marginBottom: 6 }}>
              Estado de la cita (1 clic)
            </div>
            <div className="st-chips">
              {QUICK_STATUSES.map(st => (
                <button
                  key={st}
                  type="button"
                  disabled={savingStatus}
                  onClick={() => changeQuickStatus(st)}
                  className={`st-chip ${st}${status === st ? " is-on" : ""}`}
                >
                  {STATUS_LABEL[st]}
                </button>
              ))}
            </div>
          </div>

          <dl className="cm-dl">
            <div><dt>Tratamiento</dt><dd>{booking.treatmentName}</dd></div>
            <div><dt>Espacio</dt><dd>{ROOM_LABEL[booking.room]}</dd></div>
            {booking.professionalName && <div><dt>Profesional</dt><dd>{booking.professionalName}</dd></div>}
            <div><dt>Valor</dt><dd>{clp(booking.price)}{booking.deposit > 0 ? ` (abono ${clp(booking.deposit)})` : ""}</dd></div>
            {booking.rut && <div><dt>RUT</dt><dd>{booking.rut}</dd></div>}
            {booking.phone && (
              <div>
                <dt>Teléfono</dt>
                <dd style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <a href={`tel:${booking.phone}`}>{booking.phone}</a>
                  {waDirect && <a className="btn btn-ghost btn-sm" href={waDirect} target="_blank" rel="noopener">WhatsApp</a>}
                </dd>
              </div>
            )}
            {booking.email && <div><dt>Correo</dt><dd>{booking.email}</dd></div>}
            {booking.note && <div className="full"><dt>Comentario</dt><dd>{booking.note}</dd></div>}
          </dl>

          <div className="cm-foot" style={{ flexWrap: "wrap" }}>
            {booking.patientId && (
              <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${booking.patientId}`}>Abrir ficha clínica</Link>
            )}
            <BookingActions id={booking.id} status={status} canAttend={booking.canAttend} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AgendaCalendar({
  view,
  day,
  today,
  proFilter,
  headerTitle,
  monthLabel,
  days,
  treatments,
  professionals,
  isPro,
  currentProName,
  canChair,
  prefill,
  defaultTreatment,
}: {
  view: "dia" | "semana" | "mes";
  day: string;
  today: string;
  proFilter: string;
  headerTitle: string;
  monthLabel: string;
  days: CalDayData[];
  treatments: CalTreatment[];
  professionals: CalPro[];
  isPro: boolean;
  currentProName: string;
  canChair: boolean;
  prefill?: CalPrefill | null;
  defaultTreatment?: string;
}) {
  const router = useRouter();
  const [slotModal, setSlotModal] = useState<{ date: string; start: string } | null>(prefill ? { date: day, start: "10:00" } : null);
  const [detailModal, setDetailModal] = useState<CalBooking | null>(null);
  const [removingBlock, startRemoveBlock] = useTransition();

  // Arrastrar y redimensionar citas (snap cada 15 min)
  type DragState = {
    booking: CalBooking;
    mode: "move" | "resize";
    originX: number;
    originY: number;
    grabOffsetY: number;
    origDate: string;
    origStartMin: number;
    origEndMin: number;
    date: string;
    startMin: number;
    endMin: number;
    active: boolean;
  };
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const colRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [optimistic, setOptimistic] = useState<Record<string, { date: string; start: string; end: string }>>({});
  const [toast, setToast] = useState<{ text: string; err?: boolean; waUrl?: string } | null>(null);

  useEffect(() => {
    setOptimistic({});
  }, [days]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.waUrl ? 7500 : 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (text: string, opts?: { err?: boolean; waUrl?: string }) => setToast({ text, ...opts });

  const SNAP = 15;
  const snapMin = (m: number) => Math.round(m / SNAP) * SNAP;

  const findTargetCol = (clientX: number, fallbackDate: string): { date: string; rect: DOMRect } | null => {
    let best: { date: string; rect: DOMRect; dist: number } | null = null;
    for (const [dt, el] of colRefs.current.entries()) {
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return { date: dt, rect };
      const dist = clientX < rect.left ? rect.left - clientX : clientX - rect.right;
      if (!best || dist < best.dist) best = { date: dt, rect, dist };
    }
    if (best) return { date: best.date, rect: best.rect };
    const fb = colRefs.current.get(fallbackDate);
    return fb ? { date: fallbackDate, rect: fb.getBoundingClientRect() } : null;
  };

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const movedEnough = cur.active || Math.hypot(e.clientX - cur.originX, e.clientY - cur.originY) >= 5;
      if (!movedEnough) return;

      if (cur.mode === "move") {
        const target = findTargetCol(e.clientX, cur.origDate);
        if (!target) return;
        const dur = Math.max(15, cur.origEndMin - cur.origStartMin);
        const yInCol = e.clientY - target.rect.top - cur.grabOffsetY;
        const rawMin = START_MIN + (yInCol / SLOT_H) * STEP;
        const startMin = Math.max(START_MIN, Math.min(END_MIN - dur, snapMin(rawMin)));
        const next: DragState = { ...cur, active: true, date: target.date, startMin, endMin: startMin + dur };
        dragRef.current = next;
        setDrag(next);
      } else {
        const colEl = colRefs.current.get(cur.origDate);
        if (!colEl) return;
        const rect = colEl.getBoundingClientRect();
        const yInCol = e.clientY - rect.top;
        const rawEnd = START_MIN + (yInCol / SLOT_H) * STEP;
        const endMin = Math.max(cur.origStartMin + SNAP, Math.min(END_MIN, snapMin(rawEnd)));
        const next: DragState = { ...cur, active: true, endMin };
        dragRef.current = next;
        setDrag(next);
      }
    };

    const finish = (cancelled: boolean) => {
      const cur = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!cur || cancelled) return;

      if (!cur.active) {
        if (cur.mode === "move") setDetailModal(cur.booking);
        return;
      }

      if (cur.date === cur.origDate && cur.startMin === cur.origStartMin && cur.endMin === cur.origEndMin) return;

      const newStart = toHHMM(cur.startMin);
      const newEnd = toHHMM(cur.endMin);
      setOptimistic(prev => ({ ...prev, [cur.booking.id]: { date: cur.date, start: newStart, end: newEnd } }));

      moveBookingAction(cur.booking.id, cur.date, newStart, newEnd).then(res => {
        if (res?.error) {
          setOptimistic(prev => {
            const copy = { ...prev };
            delete copy[cur.booking.id];
            return copy;
          });
          showToast(res.error, { err: true });
        } else {
          const prettyDate = cur.date.split("-").reverse().join("-");
          const waUrl = cur.mode === "move" && cur.booking.phone
            ? waHref(
                cur.booking.phone,
                `Hola ${cur.booking.name.split(" ")[0]}, te escribimos de Magnolia Derm. Tuvimos que mover tu hora de ${cur.booking.treatmentName} al ${prettyDate} a las ${newStart}. ¿Te acomoda ese horario?`,
              )
            : "";
          showToast(
            cur.mode === "move" ? `Cita movida a ${prettyDate} ${newStart}–${newEnd}` : `Duración actualizada (${newStart}–${newEnd})`,
            { waUrl: waUrl || undefined },
          );
          router.refresh();
        }
      });
    };

    const onUp = () => finish(false);
    const onCancel = () => finish(true);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [Boolean(drag), router]);

  const startDrag = (e: React.PointerEvent, b: CalBooking, mode: "move" | "resize") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.pointerType === "mouse") e.preventDefault();
    const ov = optimistic[b.id];
    const date = ov?.date ?? b.date;
    const startMin = toMin(ov?.start ?? b.start);
    const endMin = toMin(ov?.end ?? b.end);
    const cardRect = (e.currentTarget.closest(".ag-ev") as HTMLElement | null)?.getBoundingClientRect();
    const grabOffsetY = cardRect ? Math.max(0, e.clientY - cardRect.top) : 0;
    const next: DragState = {
      booking: b,
      mode,
      originX: e.clientX,
      originY: e.clientY,
      grabOffsetY,
      origDate: date,
      origStartMin: startMin,
      origEndMin: endMin,
      date,
      startMin,
      endMin,
      active: false,
    };
    dragRef.current = next;
    setDrag(next);
  };

  // Aplica posiciones optimistas para que al soltar no parpadee antes de router.refresh()
  const allBookings = days.flatMap(d => d.bookings);
  const bookingsForDay = (date: string): (CalBooking & { col: number; cols: number })[] => {
    const raw: CalBooking[] = [];
    for (const b of allBookings) {
      const ov = optimistic[b.id];
      const effDate = ov ? ov.date : b.date;
      if (effDate !== date) continue;
      raw.push(ov ? { ...b, date: ov.date, start: ov.start, end: ov.end } : b);
    }
    // Ordena por hora de inicio y calcula columnas para sobreagendamiento (lado a lado)
    const sorted = raw
      .map(b => ({ b, s: toMin(b.start), e: Math.max(toMin(b.start) + 15, toMin(b.end)) }))
      .sort((a, z) => a.s - z.s || z.e - a.e);

    const clusters: (typeof sorted)[] = [];
    let curCluster: typeof sorted = [];
    let clusterEnd = -1;
    for (const item of sorted) {
      if (!curCluster.length || item.s < clusterEnd) {
        curCluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.e);
      } else {
        clusters.push(curCluster);
        curCluster = [item];
        clusterEnd = item.e;
      }
    }
    if (curCluster.length) clusters.push(curCluster);

    const out: (CalBooking & { col: number; cols: number })[] = [];
    for (const cl of clusters) {
      const colEnds: number[] = [];
      const placed: { b: CalBooking; col: number }[] = [];
      for (const item of cl) {
        let c = colEnds.findIndex(end => end <= item.s);
        if (c === -1) {
          c = colEnds.length;
          colEnds.push(item.e);
        } else {
          colEnds[c] = item.e;
        }
        placed.push({ b: item.b, col: c });
      }
      const cols = Math.max(1, colEnds.length);
      for (const p of placed) out.push({ ...p.b, col: p.col, cols });
    }
    return out;
  };

  const hrefFor = (d: string, v = view) => {
    const q = new URLSearchParams();
    q.set("d", d);
    if (v !== "dia") q.set("v", v);
    if (proFilter) q.set("p", proFilter);
    return `/panel?${q.toString()}`;
  };

  const prevDay = view === "mes" ? addMonthsStr(day, -1) : addDaysStr(day, view === "semana" ? -7 : -1);
  const nextDay = view === "mes" ? addMonthsStr(day, 1) : addDaysStr(day, view === "semana" ? 7 : 1);

  const totalH = SLOTS.length * SLOT_H;
  const posY = (min: number) => ((Math.max(START_MIN, Math.min(END_MIN, min)) - START_MIN) / STEP) * SLOT_H;
  const heightOf = (s: number, e: number) => Math.max(22, posY(e) - posY(s) - 2);

  return (
    <>
      <section className="ag-wrap" aria-label="Calendario de agenda">
        <div className="ag-ctrl">
          <div className="ag-arrows">
            <Link className="ag-icon-btn" href={hrefFor(prevDay)} aria-label="Anterior">‹</Link>
            <Link className="ag-icon-btn" href={hrefFor(nextDay)} aria-label="Siguiente">›</Link>
          </div>
          <input
            className="input ag-date"
            type="date"
            value={day}
            aria-label="Seleccionar fecha"
            onChange={e => { if (e.target.value) router.push(hrefFor(e.target.value)); }}
          />
          <Link className={`btn ${day === today ? "btn-primary" : "btn-ghost"} ag-btn`} href={hrefFor(today)}>Hoy</Link>
          <div className="ag-views" role="group" aria-label="Vista">
            <Link className={`ag-vbtn${view === "dia" ? " on" : ""}`} href={hrefFor(day, "dia")}>Día</Link>
            <Link className={`ag-vbtn${view === "semana" ? " on" : ""}`} href={hrefFor(day, "semana")}>Semana</Link>
            <Link className={`ag-vbtn${view === "mes" ? " on" : ""}`} href={hrefFor(day, "mes")}>Mes</Link>
          </div>
        </div>

        <div className="ag-board">
          <div className="ag-pro-bar">
            <span className="ag-dot" aria-hidden="true" />
            <b>{headerTitle}</b>
            {view === "mes" ? (
              <span className="ag-month-lbl">{monthLabel}</span>
            ) : (
              <div className="ag-legend" aria-label="Leyenda de estados">
                <span><i style={{ background: "#8E5D58" }} />Confirmada</span>
                <span><i style={{ background: "#1d5d8c" }} />En espera</span>
                <span><i style={{ background: "#6b3fa0" }} />Atendiéndose</span>
                <span><i style={{ background: "#6b7f6e" }} />Atendida</span>
                <span><i style={{ background: "#c2571a" }} />No asiste</span>
              </div>
            )}
          </div>

          {view === "mes" ? (
            <div className="ag-month">
              <div className="ag-month-head">
                {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(w => <div key={w}>{w}</div>)}
              </div>
              <div className="ag-month-grid">
                {days.map(d => (
                  <Link
                    key={d.date}
                    href={hrefFor(d.date, "dia")}
                    className={`ag-mcell${d.inMonth === false ? " is-out" : ""}${d.date === today ? " is-today" : ""}${d.date === day ? " is-sel" : ""}${d.shifts.length === 0 ? " is-off" : ""}`}
                  >
                    <div className="ag-mnum">{d.dayNum}</div>
                    <div className="ag-mlist">
                      {d.bookings.slice(0, 3).map(b => (
                        <div key={b.id} className={`ag-mpill is-${b.status}`}>
                          <span>{b.start}</span> {b.name.split(" ")[0]}
                        </div>
                      ))}
                      {d.bookings.length > 3 && <div className="ag-mmore">+{d.bookings.length - 3} más</div>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <div className={`ag-grid-scroll${view === "semana" ? " is-week" : ""}`}>
              <div className="ag-col-heads" style={{ gridTemplateColumns: `64px repeat(${days.length}, minmax(${view === "semana" ? "130px" : "240px"}, 1fr))` }}>
                <div className="ag-corner" />
                {days.map(d => (
                  <Link
                    key={d.date}
                    href={hrefFor(d.date, "dia")}
                    className={`ag-day-head${d.date === today ? " is-today" : ""}${d.date === day && view === "semana" ? " is-sel" : ""}`}
                  >
                    {view === "dia" ? d.label : d.short}
                  </Link>
                ))}
              </div>

              <div className="ag-body" style={{ gridTemplateColumns: `64px repeat(${days.length}, minmax(${view === "semana" ? "130px" : "240px"}, 1fr))` }}>
                <div className="ag-times" style={{ height: totalH }}>
                  {SLOTS.map(m => (
                    <div key={m} className="ag-time" style={{ height: SLOT_H }}>
                      <span>{toHHMM(m)}</span>
                    </div>
                  ))}
                </div>

                {days.map(d => (
                  <div
                    key={d.date}
                    ref={el => {
                      if (el) colRefs.current.set(d.date, el);
                      else colRefs.current.delete(d.date);
                    }}
                    className={`ag-col${drag?.active && drag.date === d.date ? " is-drop-target" : ""}`}
                    style={{ height: totalH }}
                  >
                    {SLOTS.map(m => {
                      const open = inShifts(m, d.shifts);
                      const hhmm = toHHMM(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          className={`ag-slot ${open ? "is-open" : "is-off"}`}
                          style={{ height: SLOT_H }}
                          onClick={() => setSlotModal({ date: d.date, start: hhmm })}
                          title={`Agendar el ${d.short} a las ${hhmm}`}
                        >
                          <span className="ag-hint">Agendar a las {hhmm}</span>
                        </button>
                      );
                    })}

                    {d.blocks.map((bl, idx) => {
                      const s = toMin(bl.start), e = toMin(bl.end);
                      if (e <= START_MIN || s >= END_MIN) return null;
                      return (
                        <div
                          key={`bl-${idx}`}
                          className="ag-block"
                          style={{ top: posY(s) + 1, height: heightOf(s, e), pointerEvents: bl.id && bl.canRemove ? "auto" : "none" }}
                          title={`${bl.start}–${bl.end} · ${bl.who}: ${bl.label}`}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <b>{bl.label}</b>
                            {bl.id && bl.canRemove && (
                              <button
                                type="button"
                                className="linkbtn"
                                disabled={removingBlock}
                                onClick={() => startRemoveBlock(async () => { await removeBlockAction(bl.id!); router.refresh(); })}
                                title="Quitar bloqueo"
                                style={{ fontSize: 11 }}
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                          <span>{bl.start}–{bl.end}{bl.who ? ` · ${bl.who}` : ""}</span>
                        </div>
                      );
                    })}

                    {bookingsForDay(d.date).map(b => {
                      const s = toMin(b.start), e = toMin(b.end);
                      if (e <= START_MIN || s >= END_MIN) return null;
                      const isDraggingThis = Boolean(drag?.active && drag.booking.id === b.id);
                      const overlapStyle = b.cols > 1
                        ? {
                            left: `calc(4px + ${(b.col / b.cols) * 100}% - ${(b.col / b.cols) * 8}px)`,
                            right: "auto",
                            width: `calc((100% - 8px) / ${b.cols} - 2px)`,
                          }
                        : {};
                      return (
                        <div
                          key={b.id}
                          role="button"
                          tabIndex={0}
                          onPointerDown={ev => startDrag(ev, b, "move")}
                          onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setDetailModal(b); } }}
                          className={`ag-ev is-${b.status} is-draggable${isDraggingThis ? " is-dragging" : ""}`}
                          style={{ top: posY(s) + 1, height: heightOf(s, e), ...overlapStyle }}
                          title={`${b.start}–${b.end} · ${b.name} · ${ROOM_LABEL[b.room]} · ${STATUS_LABEL[b.status] || b.status} · ${b.treatmentName} (arrastra para mover)`}
                        >
                          <b>
                            {b.start} · {b.name}
                            <span className={`ag-room-tag is-${b.room}`}>{ROOM_SHORT[b.room]}</span>
                          </b>
                          <span>{b.treatmentName}{b.professionalName ? ` · ${b.professionalName}` : ""}</span>
                          <div
                            className="ag-resize"
                            onPointerDown={ev => startDrag(ev, b, "resize")}
                            title="Arrastra el borde inferior para cambiar la duración"
                          />
                        </div>
                      );
                    })}

                    {drag?.active && drag.date === d.date && (
                      <div
                        className="ag-ev ag-ev-ghost"
                        style={{ top: posY(drag.startMin) + 1, height: heightOf(drag.startMin, drag.endMin) }}
                      >
                        <b>{toHHMM(drag.startMin)}–{toHHMM(drag.endMin)} · {drag.booking.name}</b>
                        <span>{drag.booking.treatmentName}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {toast && (
        <div className={`ag-toast${toast.err ? " is-err" : ""}`} role="status">
          <span>{toast.text}</span>
          {toast.waUrl && (
            <a className="ag-toast-wa" href={toast.waUrl} target="_blank" rel="noopener">
              Avisar por WhatsApp
            </a>
          )}
          <button type="button" className="ag-toast-x" onClick={() => setToast(null)} aria-label="Cerrar aviso">×</button>
        </div>
      )}

      {slotModal && (
        <CreateSlotModal
          key={`${slotModal.date}-${slotModal.start}`}
          initialDate={slotModal.date}
          initialStart={slotModal.start}
          treatments={treatments}
          professionals={professionals}
          defaultPro={proFilter}
          isPro={isPro}
          currentProName={currentProName}
          canChair={canChair}
          prefill={prefill}
          defaultTreatment={defaultTreatment}
          onClose={() => setSlotModal(null)}
        />
      )}

      {detailModal && (
        <BookingDetailModal booking={detailModal} onClose={() => setDetailModal(null)} />
      )}
    </>
  );
}
