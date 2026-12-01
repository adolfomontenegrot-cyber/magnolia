"use client";
import { useActionState, useMemo, useState, useTransition } from "react";
import { onRutInput } from "@/lib/rut";
import {
  addNoteAction, addPaymentAction, closePlanAction, createPlanAction, createQuoteAction, quoteEmailAction, quoteWhatsappAction,
  controlRemindersAction, quickLinkAction, quickNoteAction, savePatientAction, setQuoteStatusAction, undoPlanSessionAction, usePlanSessionAction, voidPaymentAction,
} from "@/app/panel/records-actions";
import { keepOnError } from "@/lib/keep-form";
import { clp } from "@/lib/time";

type Opt = { id: string; name: string };
const Msg = ({ s }: { s?: { error?: string; ok?: string } }) => <p className={`msg ${s?.error ? "err" : "ok"}`} role="status">{s?.error || s?.ok}</p>;
const METHOD_OPTS = [["efectivo", "Efectivo"], ["debito", "Débito"], ["credito", "Crédito"], ["transferencia", "Transferencia"]] as const;

/* Ficha: datos del paciente (nuevo o existente) */
export type PatientData = { id: string; rut: string; firstName: string; lastName1: string; lastName2: string; phone: string; email: string; birthdate: string; note: string; gender: string; address: string; comuna: string; prevision: string; emergency: string };
export function PatientForm({ patient }: { patient?: PatientData }) {
  const [state, action, pending] = useActionState(savePatientAction.bind(null, patient?.id || ""), {});
  const p = patient;
  return (
    <form onSubmit={keepOnError(action)} className="form-grid">
      <div className="field"><label htmlFor="pf-fn">Nombre</label><input className="input" id="pf-fn" name="firstName" required defaultValue={p?.firstName} /></div>
      <div className="field"><label htmlFor="pf-rut">RUT</label><input className="input" id="pf-rut" name="rut" onInput={onRutInput} defaultValue={p?.rut} placeholder="12.345.678-9" /></div>
      <div className="field"><label htmlFor="pf-l1">Primer apellido</label><input className="input" id="pf-l1" name="lastName1" defaultValue={p?.lastName1} /></div>
      <div className="field"><label htmlFor="pf-l2">Segundo apellido</label><input className="input" id="pf-l2" name="lastName2" defaultValue={p?.lastName2} /></div>
      <div className="field"><label htmlFor="pf-ph">Teléfono</label><input className="input" id="pf-ph" name="phone" type="tel" defaultValue={p?.phone} placeholder="+56 9 …" /></div>
      <div className="field"><label htmlFor="pf-em">Correo</label><input className="input" id="pf-em" name="email" type="email" defaultValue={p?.email} /></div>
      <div className="field"><label htmlFor="pf-bd">Fecha de nacimiento</label><input className="input" id="pf-bd" name="birthdate" type="date" defaultValue={p?.birthdate} /></div>
      <div className="field"><label htmlFor="pf-g">Género</label>
        <select className="select" id="pf-g" name="gender" defaultValue={p?.gender || ""}><option value="">—</option><option>Femenino</option><option>Masculino</option><option>Otro</option></select>
      </div>
      <div className="field"><label htmlFor="pf-ad">Dirección</label><input className="input" id="pf-ad" name="address" defaultValue={p?.address} /></div>
      <div className="field"><label htmlFor="pf-co">Comuna</label><input className="input" id="pf-co" name="comuna" defaultValue={p?.comuna} placeholder="Viña del Mar" /></div>
      <div className="field"><label htmlFor="pf-pr">Previsión</label><input className="input" id="pf-pr" name="prevision" list="pf-pr-l" defaultValue={p?.prevision} />
        <datalist id="pf-pr-l"><option value="Fonasa" /><option value="Isapre" /><option value="Particular" /></datalist>
      </div>
      <div className="field"><label htmlFor="pf-em2">Contacto de emergencia</label><input className="input" id="pf-em2" name="emergency" defaultValue={p?.emergency} placeholder="Nombre y teléfono" /></div>
      <div className="field full"><label htmlFor="pf-note">Observaciones administrativas (no clínicas)</label><textarea className="input" id="pf-note" name="note" rows={2} defaultValue={p?.note} placeholder="Ej: prefiere que le escriban por WhatsApp" /></div>
      <div className="full" style={{ display: "grid", gap: 8 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : p ? "Guardar datos" : "Crear ficha"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

export function QuickNote({ id, text }: { id: string; text: string }) {
  const [state, action, pending] = useActionState(quickNoteAction.bind(null, id), {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 6 }}>
      <textarea className="input" name="quickNote" rows={2} defaultValue={text} placeholder="Notas rápidas (no clínicas): prefiere tardes, viene con su hija…" aria-label="Notas rápidas" />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-ghost btn-sm" disabled={pending}>Guardar nota rápida</button><Msg s={state} />
      </div>
    </form>
  );
}

/* Cobrar */
export function PaymentForm({ patientId, bookings, plans, pros, today, defaultBookingId }: {
  defaultBookingId?: string; patientId: string; bookings: { id: string; label: string; concept: string; due: number; professionalId: string }[];
  plans: { id: string; label: string }[]; pros: Opt[]; today: string;
}) {
  const [state, action, pending] = useActionState(addPaymentAction.bind(null, patientId), {});
  const [bookingId, setBookingId] = useState(defaultBookingId && bookings.some(b => b.id === defaultBookingId) ? defaultBookingId : "");
  const b = bookings.find(x => x.id === bookingId);
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      {bookings.length > 0 && (
        <div className="field full"><label htmlFor="pay-b">Cita</label>
          <select className="select" id="pay-b" name="bookingId" value={bookingId} onChange={e => setBookingId(e.target.value)}>
            <option value="">Sin cita (otro pago)</option>
            {bookings.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
      )}
      <div className="field full"><label htmlFor="pay-c">Concepto</label><input className="input" id="pay-c" name="concept" required key={`c-${bookingId}`} defaultValue={b?.concept} placeholder="Ej: Toxina botulínica 3 zonas" /></div>
      <div className="field"><label htmlFor="pay-a">Monto</label><input className="input" id="pay-a" name="amount" inputMode="numeric" required key={`a-${bookingId}`} defaultValue={b?.due || ""} placeholder="$" /></div>
      <div className="field"><label htmlFor="pay-m">Medio de pago</label>
        <select className="select" id="pay-m" name="method" defaultValue="debito">{METHOD_OPTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="pay-p">Profesional</label>
        <select className="select" id="pay-p" name="professionalId" key={`p-${bookingId}`} defaultValue={b?.professionalId || ""}>
          <option value="">—</option>{pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="pay-d">Fecha</label><input className="input" id="pay-d" name="date" type="date" defaultValue={today} /></div>
      {plans.length > 0 && (
        <div className="field full"><label htmlFor="pay-pl">Abona a un plan</label>
          <select className="select" id="pay-pl" name="planId" defaultValue=""><option value="">No</option>{plans.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </div>
      )}
      <div className="full" style={{ display: "grid", gap: 8 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Anotando…" : "Anotar pago"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

export function VoidPaymentButton({ id, patientId }: { id: string; patientId: string }) {
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  return ask ? (
    <span style={{ display: "inline-flex", gap: 6 }}>
      <button className="linkbtn danger" disabled={pending} onClick={() => start(() => voidPaymentAction(id, patientId))}>Sí, anular</button>
      <button className="linkbtn" onClick={() => setAsk(false)}>No</button>
    </span>
  ) : <button className="linkbtn" onClick={() => setAsk(true)}>Anular</button>;
}

/* Sesiones / notas clínicas */
export function NoteForm({
  patientId,
  bookings,
  nextSession = 1,
  todayLabel = "",
  professionalName = "",
}: {
  patientId: string;
  bookings: { id: string; label: string }[];
  nextSession?: number;
  todayLabel?: string;
  professionalName?: string;
}) {
  const [state, action, pending] = useActionState(addNoteAction.bind(null, patientId), {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 10 }} key={state?.ok}>
      <div className="ses-meta">
        <div className="field">
          <label>Número de sesión</label>
          <input className="input" value={nextSession} readOnly style={{ background: "var(--bg)" }} />
        </div>
        <div className="field">
          <label>Fecha</label>
          <input className="input" value={todayLabel} readOnly style={{ background: "var(--bg)" }} />
        </div>
      </div>

      {professionalName && (
        <div className="field">
          <label>Profesional a cargo</label>
          <div className="ses-pro">
            <span className="ses-check" aria-hidden="true">✓</span>
            <span>{professionalName}</span>
          </div>
        </div>
      )}

      {bookings.length > 0 && (
        <div className="field"><label htmlFor="nt-b">Cita asociada (opcional)</label>
          <select className="select" id="nt-b" name="bookingId" defaultValue={bookings[0]?.id}><option value="">Sin cita</option>{bookings.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</select>
        </div>
      )}

      <div className="field">
        <label htmlFor="nt-m">Tratamiento realizado o motivo de cita</label>
        <input className="input" id="nt-m" name="motive" placeholder="Ej: Toxina botulínica tercio superior, control post tratamiento" />
      </div>

      <div className="field">
        <label htmlFor="nt-t">Observaciones e indicaciones</label>
        <textarea className="input" id="nt-t" name="text" rows={4} required placeholder="Producto, dosis / unidades, lote, zonas tratadas, indicaciones, próximo control…" />
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Guardando…" : "Guardar sesión"}</button>
        <a className="btn btn-ghost btn-sm" href="?tab=indicaciones">Enviar indicación</a>
        <a className="btn btn-ghost btn-sm" href="?tab=consentimiento">Enviar consentimiento</a>
      </div>
      <Msg s={state} />
      <small className="muted">Las sesiones guardadas no se editan ni se borran. Para corregir, registra una nueva sesión aclaratoria.</small>
    </form>
  );
}

/* Planes de sesiones */
export function PlanForm({ patients, patientId, treatments, pros, today }: { patients?: { id: string; label: string }[]; patientId?: string; treatments: { id: string; name: string; price: number }[]; pros: Opt[]; today: string }) {
  const [state, action, pending] = useActionState(createPlanAction, {});
  const [tid, setTid] = useState(treatments[0]?.id || "");
  const [n, setN] = useState(3);
  const t = treatments.find(x => x.id === tid);
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      {patientId ? <input type="hidden" name="patientId" value={patientId} /> : <PatientPicker patients={patients || []} />}
      <div className="field full"><label htmlFor="pl-t">Tratamiento</label>
        <select className="select" id="pl-t" name="treatmentId" value={tid} onChange={e => setTid(e.target.value)}>{treatments.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="pl-n">Sesiones</label><input className="input" id="pl-n" name="sessions" type="number" min={2} max={50} value={n} onChange={e => setN(Number(e.target.value))} /></div>
      <div className="field"><label htmlFor="pl-pr">Precio del plan</label><input className="input" id="pl-pr" name="price" inputMode="numeric" key={`${tid}-${n}`} defaultValue={t ? t.price * n : ""} /></div>
      <div className="field"><label htmlFor="pl-s">Inicio</label><input className="input" id="pl-s" name="startDate" type="date" defaultValue={today} /></div>
      <div className="field"><label htmlFor="pl-m">Vigencia</label>
        <select className="select" id="pl-m" name="months" defaultValue="3">{[1, 2, 3, 4, 6, 9, 12].map(m => <option key={m} value={m}>{m} {m === 1 ? "mes" : "meses"}</option>)}</select>
      </div>
      <div className="field full"><label htmlFor="pl-name">Nombre (opcional)</label><input className="input" id="pl-name" name="name" placeholder={t ? `${n} sesiones ${t.name}` : ""} /></div>
      <div className="field"><label htmlFor="pl-paid">Paga ahora (opcional)</label><input className="input" id="pl-paid" name="paid" inputMode="numeric" placeholder="$0" /></div>
      <div className="field"><label htmlFor="pl-me">Medio</label>
        <select className="select" id="pl-me" name="method" defaultValue="debito">{METHOD_OPTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="field full"><label htmlFor="pl-pro">Profesional (para la venta)</label>
        <select className="select" id="pl-pro" name="professionalId" defaultValue=""><option value="">—</option>{pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      <div className="full" style={{ display: "grid", gap: 8 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear plan"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

export function PlanSessionControls({ planId, pros, canUse, canUndo, today }: { planId: string; pros: Opt[]; canUse: boolean; canUndo: boolean; today: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      {canUse && (open ? (
        <form style={{ display: "flex", gap: 6, flexWrap: "wrap" }} onSubmit={e => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { await usePlanSessionAction(planId, fd); setOpen(false); }); }}>
          <input className="input" type="date" name="date" defaultValue={today} style={{ width: "auto" }} aria-label="Fecha de la sesión" />
          <select className="select" name="professionalId" style={{ width: "auto" }} aria-label="Profesional"><option value="">—</option>{pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <button className="btn btn-primary btn-sm" disabled={pending}>Descontar</button>
          <button type="button" className="linkbtn" onClick={() => setOpen(false)}>Cancelar</button>
        </form>
      ) : <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>Descontar sesión</button>)}
      {canUndo && <button className="linkbtn" disabled={pending} onClick={() => start(() => undoPlanSessionAction(planId))}>Deshacer última</button>}
      {canUse && <button className="linkbtn" disabled={pending} onClick={() => start(() => closePlanAction(planId))}>Cerrar plan</button>}
    </div>
  );
}

function PatientPicker({ patients, defaultId }: { patients: { id: string; label: string }[]; defaultId?: string }) {
  const [text, setText] = useState(patients.find(p => p.id === defaultId)?.label || "");
  const match = patients.find(p => p.label === text);
  return (
    <div className="field full">
      <label htmlFor="pp">Paciente</label>
      <input className="input" id="pp" list="pp-list" value={text} onChange={e => setText(e.target.value)} placeholder="Busca por nombre o RUT" autoComplete="off" />
      <datalist id="pp-list">{patients.map(p => <option key={p.id} value={p.label} />)}</datalist>
      <input type="hidden" name="patientId" value={match?.id || ""} />
      {text && !match && <small className="muted">Elige un paciente de la lista. Si es nuevo, créalo primero en Pacientes.</small>}
    </div>
  );
}

/* Presupuestos */
type Item = { treatmentId: string; name: string; qty: number; price: number };
export function QuoteBuilder({ patients, treatments, defaultPatientId, today, clinicLogo }: {
  patients: { id: string; label: string; name: string }[]; treatments: { id: string; name: string; price: number }[];
  defaultPatientId?: string; today: string; clinicLogo: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(createQuoteAction, {});
  const [items, setItems] = useState<Item[]>([]);
  const [pick, setPick] = useState("");
  const [pText, setPText] = useState(patients.find(p => p.id === defaultPatientId)?.label || "");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(today);
  const [days, setDays] = useState(30);
  const [wa, startWa] = useTransition();
  const patient = patients.find(p => p.label === pText);
  const total = useMemo(() => items.reduce((s, i) => s + i.qty * i.price, 0), [items]);
  const until = useMemo(() => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + (days || 0)); return d.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }, [date, days]);
  const add = (label: string) => {
    const t = treatments.find(x => x.name === label);
    if (!t) return;
    setItems(xs => xs.some(x => x.treatmentId === t.id) ? xs.map(x => x.treatmentId === t.id ? { ...x, qty: x.qty + 1 } : x) : [...xs, { treatmentId: t.id, name: t.name, qty: 1, price: t.price }]);
    setPick("");
  };
  const upd = (i: number, patch: Partial<Item>) => setItems(xs => xs.map((x, j) => j === i ? { ...x, ...patch } : x));
  const savedId = state && "id" in state ? state.id : undefined;
  // La ventana se abre en el mismo toque (si no, el navegador la bloquea) y después se le pone el enlace de WhatsApp.
  const sendWa = (id: string) => {
    const win = window.open("about:blank", "_blank");
    startWa(async () => { const r = await quoteWhatsappAction(id); if (r.url && win) win.location.href = r.url; else win?.close(); });
  };

  return (
    <div className="agenda" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
      <form className="panel-box" style={{ display: "grid", gap: 12 }} onSubmit={e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        fd.set("items", JSON.stringify(items));
        startWa(() => action(fd));
      }}>
        <h2 style={{ margin: 0 }}>Nuevo presupuesto</h2>
        <div className="form-grid" style={{ gridTemplateColumns: "2fr 1fr 1fr" }}>
          <div className="field">
            <label htmlFor="q-p">Paciente</label>
            <input className="input" id="q-p" list="q-p-list" value={pText} onChange={e => setPText(e.target.value)} placeholder="Busca una paciente registrada" autoComplete="off" />
            <datalist id="q-p-list">{patients.map(p => <option key={p.id} value={p.label} />)}</datalist>
            <input type="hidden" name="patientId" value={patient?.id || ""} />
          </div>
          <div className="field"><label htmlFor="q-d">Fecha</label><input className="input" id="q-d" name="date" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="q-v">Válido (días)</label><input className="input" id="q-v" name="validDays" type="number" min={1} max={365} value={days} onChange={e => setDays(Number(e.target.value))} /></div>
        </div>
        <div className="field">
          <label htmlFor="q-t">Agregar tratamiento</label>
          <input className="input" id="q-t" list="q-t-list" value={pick} placeholder="Busca en tu lista de precios…" autoComplete="off"
            onChange={e => { setPick(e.target.value); if (treatments.some(t => t.name === e.target.value)) add(e.target.value); }} />
          <datalist id="q-t-list">{treatments.map(t => <option key={t.id} value={t.name}>{clp(t.price)}</option>)}</datalist>
        </div>
        {items.map((it, i) => (
          <div key={it.treatmentId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 64px 110px auto", gap: 6, alignItems: "center" }}>
            <input className="input" value={it.name} onChange={e => upd(i, { name: e.target.value })} aria-label="Tratamiento" />
            <input className="input" type="number" min={1} value={it.qty} onChange={e => upd(i, { qty: Math.max(1, Number(e.target.value)) })} aria-label="Cantidad" />
            <input className="input" inputMode="numeric" value={it.price} onChange={e => upd(i, { price: Number(e.target.value.replace(/\D/g, "")) })} aria-label="Valor unitario" />
            <button type="button" className="linkbtn danger" onClick={() => setItems(xs => xs.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        ))}
        <div className="field"><label htmlFor="q-n">Nota para el paciente (opcional)</label><textarea className="input" id="q-n" name="note" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej: Se sugiere comenzar con toxina y a los 15 días ácido hialurónico." /></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, borderTop: "2px solid var(--ink)", paddingTop: 10 }}><b>Total</b><b>{clp(total)}</b></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" name="send" value="" disabled={pending}>Guardar</button>
          <button className="btn btn-primary" name="send" value="correo" disabled={pending}>Guardar y enviar por correo</button>
        </div>
        <Msg s={state} />
        {savedId && !state?.error && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={wa} onClick={() => sendWa(savedId)}>Enviar por WhatsApp</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setItems([]); setNote(""); }}>Hacer otro</button>
          </div>
        )}
      </form>
      <section className="panel-box quote-doc" aria-label="Vista previa">
        {clinicLogo}
        <h2 style={{ margin: "10px 0 2px" }}>Presupuesto</h2>
        <p className="muted" style={{ margin: "0 0 12px", borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>Plan de tratamiento personalizado · Magnolia Derm</p>
        <p style={{ display: "flex", justifyContent: "space-between", margin: "0 0 10px" }}><span>Paciente: <b>{patient?.name || "—"}</b></span><span className="muted">{new Date(date + "T12:00:00Z").toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</span></p>
        <QuoteTable items={items} total={total} />
        {note && <p style={{ whiteSpace: "pre-wrap" }}>{note}</p>}
        <p className="muted" style={{ fontSize: 12 }}>Presupuesto válido por {days} días, hasta el {until}. Valores en pesos chilenos, IVA incluido.</p>
      </section>
    </div>
  );
}

export function QuoteTable({ items, total }: { items: Item[]; total: number }) {
  return (
    <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 0 }}>
      <thead><tr><th>Tratamiento</th><th style={{ textAlign: "center" }}>Cant.</th><th style={{ textAlign: "right" }}>Valor</th></tr></thead>
      <tbody>
        {items.length === 0 && <tr><td colSpan={3} className="muted" style={{ textAlign: "center", padding: 24 }}>Agrega tratamientos para ver el presupuesto.</td></tr>}
        {items.map((it, i) => <tr key={i}><td>{it.name}</td><td style={{ textAlign: "center" }}>{it.qty}</td><td style={{ textAlign: "right" }}>{clp(it.qty * it.price)}</td></tr>)}
        {items.length > 0 && <tr><td colSpan={2}><b>Total</b></td><td style={{ textAlign: "right" }}><b>{clp(total)}</b></td></tr>}
      </tbody>
    </table></div>
  );
}

export function QuoteRowActions({ id, status, hasEmail }: { id: string; status: string; hasEmail: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => {
        const win = window.open("about:blank", "_blank");
        start(async () => { const r = await quoteWhatsappAction(id); if (r.url && win) win.location.href = r.url; else { win?.close(); setMsg(r.error || ""); } });
      }}>WhatsApp</button>
      {hasEmail && <button className="btn btn-ghost btn-sm" disabled={pending} onClick={() => start(async () => { const r = await quoteEmailAction(id); setMsg(r.error || r.ok || ""); })}>Correo</button>}
      {status !== "aceptado" && <button className="linkbtn" disabled={pending} onClick={() => start(() => setQuoteStatusAction(id, "aceptado"))}>Aceptado</button>}
      {status !== "rechazado" && <button className="linkbtn" disabled={pending} onClick={() => start(() => setQuoteStatusAction(id, "rechazado"))}>No aceptado</button>}
      {msg && <small className="muted">{msg}</small>}
    </div>
  );
}

export function ControlRemindersButton() {
  const [state, action, pending] = useActionState(controlRemindersAction, {});
  return (
    <form action={action} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn btn-ghost btn-sm" disabled={pending}>{pending ? "Avisando…" : "Avisar controles ahora"}</button>
      <Msg s={state} />
    </form>
  );
}

/** Manda al paciente su link de agendamiento rápido. */
export function QuickLinkButton({ patientId }: { patientId: string }) {
  const [pending, start] = useTransition();
  const [url, setUrl] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => {
        const win = window.open("about:blank", "_blank");
        start(async () => { const r = await quickLinkAction(patientId); if (r.wa && win) win.location.href = r.wa; else win?.close(); if (r.url) setUrl(r.url); });
      }}>Link de agendamiento rápido</button>
      {url && <small className="muted">Enviado por WhatsApp · <a href={url} target="_blank" rel="noopener">ver link</a></small>}
    </span>
  );
}
