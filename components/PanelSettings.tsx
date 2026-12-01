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
        <h2 style={{ margin: 0 }}>Reservas online</h2>
        <div className="field"><label htmlFor="deposit">Abono al reservar (CLP)</label><input className="input" id="deposit" name="deposit" type="number" min={0} step={1000} defaultValue={settings.deposit} /></div>
        <div className="field"><label htmlFor="chairs">Sillones (pacientes a la vez)</label><input className="input" id="chairs" name="chairs" type="number" min={1} max={10} defaultValue={settings.chairs} /></div>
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
      <section className="panel-box" style={{ display: "grid", gap: 14 }}>
        <h2 style={{ margin: 0 }}>Sillón y arriendo</h2>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Los dentistas externos arriendan desde <a href="/arriendo" target="_blank">/arriendo</a> (enlace privado: no aparece en la web) y pagan todo online.
          Los turnos marcados como “protegidos” en Profesionales son solo para sus pacientes y no se arriendan. Las demás horas libres las puede tomar quien llegue primero: un paciente o un arriendo.
        </p>
        <div className="form-grid">
          <div className="field"><label htmlFor="co">Sillón disponible desde</label><input className="input" id="co" name="chairOpen" type="time" defaultValue={settings.chairOpen} /></div>
          <div className="field"><label htmlFor="cc">hasta</label><input className="input" id="cc" name="chairClose" type="time" defaultValue={settings.chairClose} /></div>
          <div className="field"><label htmlFor="rp">Precio por hora (CLP). 0 = arriendo online apagado</label><input className="input" id="rp" name="rentalPrice" type="number" min={0} step={1000} defaultValue={settings.rentalPrice} /></div>
          <div className="field"><label htmlFor="rm">Mínimo de horas por arriendo</label><input className="input" id="rm" name="rentalMinHours" type="number" min={1} max={12} defaultValue={settings.rentalMinHours} /></div>
          <div className="field"><label htmlFor="rr">Abrir turnos protegidos vacíos para arriendo (horas antes; 0 = nunca)</label><input className="input" id="rr" name="rentalReleaseHours" type="number" min={0} max={336} defaultValue={settings.rentalReleaseHours} /></div>
          <div className="field"><label htmlFor="rd">Se puede arrendar hasta (días)</label><input className="input" id="rd" name="rentalDaysAhead" type="number" min={1} max={120} defaultValue={settings.rentalDaysAhead} /></div>
        </div>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar cambios"}</button>
      </section>
    </form>
  );
}
