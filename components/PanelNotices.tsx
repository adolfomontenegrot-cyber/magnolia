"use client";
import { useActionState } from "react";
import { sendBroadcast, sendRemindersNow } from "@/app/panel/actions";
import { keepOnError } from "@/lib/keep-form";

export function BroadcastForm() {
  const [state, action, pending] = useActionState(sendBroadcast, {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 12 }} key={state?.ok}>
      <div className="field"><label htmlFor="bc-title">Título</label><input className="input" id="bc-title" name="title" maxLength={60} required placeholder="Ej: Novedades en Magnolia Derm" /></div>
      <div className="field"><label htmlFor="bc-body">Mensaje</label><textarea className="input" id="bc-body" name="body" rows={3} maxLength={180} required placeholder="Ej: 15% en perfilado de labios hasta el 20 de diciembre. Reserva tu hora en la app." /></div>
      <div className="field"><label htmlFor="bc-url">Al tocar el aviso, abrir</label>
        <select className="select" id="bc-url" name="url" defaultValue="/">
          <option value="/">Portada</option>
          <option value="/reservar/evaluacion">Reservar evaluación</option>
          <option value="/?cat=labios#tratamientos">Tratamientos de labios</option>
          <option value="/?cat=nariz#tratamientos">Rinomodelación</option>
          <option value="/?cat=armonizacion#tratamientos">Ácido hialurónico</option>
          <option value="/#dentales">Dental</option>
        </select>
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Enviar aviso"}</button>
      <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
    </form>
  );
}

export function RemindersButton() {
  const [state, action, pending] = useActionState(sendRemindersNow, {});
  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <button className="btn btn-ghost" disabled={pending}>{pending ? "Enviando…" : "Enviar recordatorios de mañana"}</button>
      <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
    </form>
  );
}
