"use client";
import { useActionState, useState, useTransition } from "react";
import { onRutInput } from "@/lib/rut";
import { addBlockAction, addManualBooking, removeBlockAction, removeBooking, setBookingStatus } from "@/app/panel/actions";
import { attendBookingAction } from "@/app/panel/records-actions";
import { STATUS_LABEL } from "@/lib/catalog";
import { clp } from "@/lib/time";
import { keepOnError } from "@/lib/keep-form";

export function BookingActions({ id, status, canAttend }: { id: string; status: string; canAttend?: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="acts">
      {canAttend && <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => start(() => attendBookingAction(id))}>{status === "atendida" ? "Abrir atención" : "Realizar atención"}</button>}
      <select className="select" style={{ width: "auto", padding: "6px 8px", fontSize: 13 }} aria-label="Cambiar estado" value={status} disabled={pending}
        onChange={e => { const v = e.target.value; start(() => setBookingStatus(id, v)); }}>
        {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {confirm ? (
        <>
          <button className="linkbtn danger" disabled={pending} onClick={() => start(() => removeBooking(id))}>Sí, eliminar</button>
          <button className="linkbtn" onClick={() => setConfirm(false)}>No</button>
        </>
      ) : <button className="linkbtn" onClick={() => setConfirm(true)}>Eliminar</button>}
    </div>
  );
}

type Prefill = { id: string; name: string; phone: string; email: string; rut: string };

export function AddBookingForm({ treatments, professionals, defaultDate, defaultStart = "10:00", defaultPro, patient, defaultTreatment }: { treatments: { id: string; name: string; price: number }[]; professionals: { id: string; name: string }[]; defaultDate: string; defaultStart?: string; defaultPro: string; patient?: Prefill | null; defaultTreatment?: string }) {
  const [state, action, pending] = useActionState(addManualBooking, {});
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={`${state?.ok || ""}-${defaultDate}-${defaultStart}`}>
      {patient && <input type="hidden" name="patientId" value={patient.id} />}
      {patient && <p className="full muted" style={{ margin: 0, fontSize: 13 }}>Agendando a la ficha de <b>{patient.name}</b>.</p>}
      <div className="field full"><label htmlFor="ab-name">Paciente</label><input className="input" id="ab-name" name="name" required placeholder="Nombre y apellidos" defaultValue={patient?.name} /></div>
      <div className="field"><label htmlFor="ab-rut">RUT</label><input className="input" id="ab-rut" name="rut" onInput={onRutInput} placeholder="12.345.678-9" defaultValue={patient?.rut} /></div>
      <div className="field"><label htmlFor="ab-phone">Teléfono</label><input className="input" id="ab-phone" name="phone" type="tel" placeholder="+56 9 …" defaultValue={patient?.phone} /></div>
      <div className="field full"><label htmlFor="ab-email">Correo</label><input className="input" id="ab-email" name="email" type="email" placeholder="opcional" defaultValue={patient?.email} /></div>
      <div className="field full"><label htmlFor="ab-tr">Tratamiento</label>
        <select className="select" id="ab-tr" name="treatment" required defaultValue={defaultTreatment}>
          {treatments.map(t => <option key={t.id} value={t.id}>{t.name} — {clp(t.price)}</option>)}
        </select>
      </div>
      {professionals.length > 0 && (
        <div className="field full"><label htmlFor="ab-pro">Profesional</label>
          <select className="select" id="ab-pro" name="professional" defaultValue={defaultPro || professionals[0]?.id}>
            {professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      <div className="field"><label htmlFor="ab-date">Fecha</label><input className="input" id="ab-date" name="date" type="date" required defaultValue={defaultDate} /></div>
      <div className="field"><label htmlFor="ab-time">Hora</label><input className="input" id="ab-time" name="start" type="time" step={900} required defaultValue={defaultStart} /></div>
      <div className="field full"><label htmlFor="ab-note">Nota</label><input className="input" id="ab-note" name="note" placeholder="Ej: llegó por Instagram" /></div>
      <label className="full" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
        <input type="checkbox" name="force" /> Agendar igual si choca con otra reserva
      </label>
      <div className="full" style={{ display: "grid", gap: 8 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar reserva"}</button>
        <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
      </div>
    </form>
  );
}

export function BlockForm({ professionals, defaultPro, defaultDate, canChair }: { professionals: { id: string; name: string }[]; defaultPro: string; defaultDate: string; canChair: boolean }) {
  const [state, action, pending] = useActionState(addBlockAction, {});
  const [allDay, setAllDay] = useState(false);
  const [chair, setChair] = useState(false);
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      {canChair && (
        <label className="full" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
          <input type="checkbox" name="chair" checked={chair} onChange={e => setChair(e.target.checked)} style={{ marginTop: 3 }} />
          <span><b>Todo el sillón</b> <span className="muted" style={{ fontSize: 13 }}>(nadie puede reservar ni arrendar en ese rato)</span></span>
        </label>
      )}
      {!chair && professionals.length > 0 && (
        <div className="field full"><label htmlFor="bl-pro">Profesional</label>
          <select className="select" id="bl-pro" name="professional" defaultValue={defaultPro || professionals[0]?.id}>
            {professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      <div className="field full"><label htmlFor="bl-date">Día</label><input className="input" id="bl-date" name="date" type="date" required defaultValue={defaultDate} /></div>
      <label className="full" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
        <input type="checkbox" name="allDay" checked={allDay} onChange={e => setAllDay(e.target.checked)} /> Todo el día
      </label>
      {!allDay && <>
        <div className="field"><label htmlFor="bl-s">Desde</label><input className="input" id="bl-s" name="start" type="time" step={900} defaultValue="13:00" /></div>
        <div className="field"><label htmlFor="bl-e">Hasta</label><input className="input" id="bl-e" name="end" type="time" step={900} defaultValue="14:00" /></div>
      </>}
      <div className="field full"><label htmlFor="bl-n">Motivo (opcional, solo lo ve el equipo)</label><input className="input" id="bl-n" name="note" placeholder="Ej: almuerzo, trámite, congreso" /></div>
      <div className="full" style={{ display: "grid", gap: 8 }}>
        <button className="btn btn-ghost" disabled={pending}>{pending ? "Bloqueando…" : chair ? "Marcar sillón ocupado" : "Bloquear horario"}</button>
        <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
      </div>
    </form>
  );
}

export function RemoveBlockButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return <button className="linkbtn" disabled={pending} onClick={() => start(() => removeBlockAction(id))}>Quitar</button>;
}
