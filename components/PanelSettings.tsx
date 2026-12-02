"use client";
import { useActionState } from "react";
import { updateSettings } from "@/app/panel/actions";
import { WEEKDAYS } from "@/lib/catalog";
import type { Settings } from "@/lib/db";
import { keepOnError } from "@/lib/keep-form";
import HoursRow from "./HoursRow";

export default function SettingsForm({ settings }: { settings: Settings }) {
  const [state, action, pending] = useActionState(updateSettings, {});
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <form onSubmit={keepOnError(action)} className="agenda">
      <section className="panel-box">
        <h2>Horario de la clínica</h2>
        <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>Es el horario que se muestra en la web. Las horas que se pueden reservar dependen del horario de cada profesional.</p>
        {order.map(d => {
          const h = settings.hours[String(d)];
          return <HoursRow key={d} day={d} label={WEEKDAYS[d]} onLabel="Abierto" offLabel="Cerrado" open={h?.open} close={h?.close} />;
        })}
        <div className="field" style={{ marginTop: 16 }}>
          <label htmlFor="closed">Días que la clínica cierra (feriados): nadie recibe reservas</label>
          <textarea className="input" id="closed" name="closedDates" rows={2} defaultValue={settings.closedDates.join(", ")} placeholder="2026-12-25, 2027-01-01" />
        </div>
      </section>
      <section className="panel-box" style={{ display: "grid", gap: 14 }}>
        <h2 style={{ margin: 0 }}>Espacios y reservas online</h2>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Cada tratamiento se asigna a una <b>Sala de Procedimientos</b> o al <b>Pabellón de Cirugía Menor</b> (en Tratamientos).
          Ambos tipos de espacio se agendan en paralelo sin bloquearse entre sí (actualmente {settings.chairs + (settings.pabellones ?? 1)} sitios de procedimientos simultáneos).
        </p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="chairs">Salas de Procedimientos / Gabinetes (simultáneos)</label>
            <input className="input" id="chairs" name="chairs" type="number" min={1} max={10} defaultValue={settings.chairs} />
          </div>
          <div className="field">
            <label htmlFor="pabellones">Pabellones de Cirugía Menor (simultáneos)</label>
            <input className="input" id="pabellones" name="pabellones" type="number" min={1} max={5} defaultValue={settings.pabellones ?? 1} />
          </div>
        </div>
        <div className="field"><label htmlFor="deposit">Abono al reservar (CLP)</label><input className="input" id="deposit" name="deposit" type="number" min={0} step={1000} defaultValue={settings.deposit} /></div>
        <div className="field"><label htmlFor="step">Horas cada</label>
          <select className="select" id="step" name="slotStep" defaultValue={settings.slotStep}>
            {[15, 20, 30, 60].map(m => <option key={m} value={m}>{m} minutos</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="ahead">Se puede reservar hasta (días)</label><input className="input" id="ahead" name="daysAhead" type="number" min={1} max={120} defaultValue={settings.daysAhead} /></div>
        <div className="field"><label htmlFor="lead">Anticipación mínima (minutos)</label><input className="input" id="lead" name="leadMinutes" type="number" min={0} step={15} defaultValue={settings.leadMinutes} /></div>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar cambios"}</button>
        <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
      </section>
    </form>
  );
}
