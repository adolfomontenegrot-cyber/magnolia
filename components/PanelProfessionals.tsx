"use client";
import { useActionState, useState } from "react";
import { subscribePush, type SubscribeResult } from "@/lib/pwa-client";
import { changeOwnPasswordAction, createProfessional, updateProfessional } from "@/app/panel/actions";
import { WEEKDAYS, photoUrl } from "@/lib/catalog";
import type { Professional } from "@/lib/db";
import { keepOnError } from "@/lib/keep-form";
import HoursRow from "./HoursRow";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

const PUSH_MSG: Record<SubscribeResult, string> = {
  ok: "Listo: este teléfono recibirá los avisos de reemplazo.",
  denied: "No diste permiso para notificaciones. Actívalas en la configuración del navegador.",
  unsupported: "Este navegador no permite notificaciones.",
  "needs-install": "En iPhone primero instala la app (Compartir → Agregar a inicio), ábrela y vuelve a tocar el botón.",
  error: "No se pudo activar. Intenta de nuevo.",
};

/** Activa en el teléfono de esta persona los avisos de "¿puedes reemplazar?". */
export function StaffPushButton({ pro }: { pro: Professional }) {
  const [state, setState] = useState<SubscribeResult | "idle" | "busy">("idle");
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return null;
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="btn btn-ghost btn-sm" style={{ whiteSpace: "normal", textAlign: "left" }} disabled={state === "busy"}
        onClick={async () => { setState("busy"); setState(await subscribePush({ professionalId: pro.id })); }}>
        Avisos de reemplazo en este teléfono
      </button>
      {state !== "idle" && state !== "busy" && <small className="muted">{PUSH_MSG[state]}</small>}
    </div>
  );
}

export function ProfessionalForm({ pro, treatments, selected, serviceEmail, hasPassword, canSetPassword }: { pro: Professional; treatments: { id: string; name: string }[]; selected: string[]; serviceEmail: string; hasPassword: boolean; canSetPassword: boolean }) {
  const [state, action, pending] = useActionState(updateProfessional.bind(null, pro.id), {});
  return (
    <form onSubmit={keepOnError(action)} className="panel-box" style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
          <div className="pro-photo" style={{ width: 120 }}>
            {pro.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={photoUrl(pro.photo)} alt={`Foto de ${pro.name}`} />
              : <span>Sin foto</span>}
          </div>
          <label htmlFor={`f-${pro.id}`} style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>{pro.photo ? "Cambiar foto" : "Subir foto"} (JPG o PNG, máx. 5 MB)</label>
          <input id={`f-${pro.id}`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" style={{ fontSize: 12, maxWidth: 160 }} />
          {pro.photo && <label style={{ fontSize: 12, display: "flex", gap: 6 }}><input type="checkbox" name="removePhoto" /> Quitar foto</label>}
        </div>
        <div className="form-grid" style={{ flex: "1 1 320px" }}>
          <div className="field"><label htmlFor={`n-${pro.id}`}>Nombre</label><input className="input" id={`n-${pro.id}`} name="name" defaultValue={pro.name} required /></div>
          <div className="field"><label htmlFor={`t-${pro.id}`}>Especialidad (se muestra al paciente)</label><input className="input" id={`t-${pro.id}`} name="title" defaultValue={pro.title} placeholder="Ej: Odontóloga · Armonización orofacial" /></div>
          <div className="field full"><label htmlFor={`b-${pro.id}`}>Presentación (aparece en su página)</label><textarea className="input" id={`b-${pro.id}`} name="bio" rows={4} defaultValue={pro.bio} placeholder="Formación, años de experiencia, en qué se especializa, cómo trabaja." /></div>
          <div className="field"><label htmlFor={`e-${pro.id}`}>Correo (para pedirle reemplazos)</label><input className="input" id={`e-${pro.id}`} name="email" type="email" defaultValue={pro.email} placeholder="nombre@correo.cl" /></div>
          <div className="field"><label htmlFor={`g-${pro.id}`}>Su Google Calendar (correo o ID del calendario)</label><input className="input" id={`g-${pro.id}`} name="calendarId" defaultValue={pro.calendarId} placeholder="nombre@gmail.com" /></div>
          <div className="field full muted" style={{ fontSize: 12 }}>
            Lo que anote como ocupado en su Google Calendar lo bloquea en la web y, si tenía paciente, se pide reemplazo.
            {serviceEmail ? <> Debe compartir su calendario con <b>{serviceEmail}</b> (basta “Ver solo libre/ocupado”).</> : " Google Calendar aún no está conectado."}
          </div>
          {canSetPassword && (
            <div className="field full">
              <label htmlFor={`pw-${pro.id}`}>Su clave del panel {hasPassword ? "(ya tiene; escribe una nueva para cambiarla)" : "(aún no tiene)"}</label>
              <input className="input" id={`pw-${pro.id}`} name="password" type="password" autoComplete="new-password" minLength={8} placeholder="Mínimo 8 caracteres" />
              <small className="muted" style={{ display: "block", marginTop: 4 }}>Con su clave entra al panel con su nombre y puede ver y escribir notas clínicas. Recepción no las ve.</small>
              {hasPassword && <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 4 }}><input type="checkbox" name="removePassword" /> Quitarle la clave</label>}
            </div>
          )}
          <div className="field full"><StaffPushButton pro={pro} /></div>
          <div className="field full muted" style={{ fontSize: 13 }}>Su página: <a href={`/equipo/${pro.id}`} target="_blank">/equipo/{pro.id}</a></div>
        </div>
      </div>
      <div className="agenda" style={{ gap: 20 }}>
        <div>
          <b style={{ display: "block", marginBottom: 6 }}>Días y horario</b>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, marginBottom: 8 }}>
            <input type="checkbox" name="shiftsFromCalendar" defaultChecked={pro.shiftsFromCalendar} style={{ marginTop: 3 }} />
            <span>Sus turnos se manejan en el calendario <b>Turnos Magnolia</b> (eventos con su nombre; se arrastran para cambiar una semana). Este horario queda de respaldo, por si Google no responde.</span>
          </label>
          {ORDER.map(d => {
            const h = pro.hours[String(d)];
            return <HoursRow key={d} day={d} label={WEEKDAYS[d]} onLabel="Atiende" offLabel="No atiende" open={h?.open} close={h?.close} />;
          })}
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor={`c-${pro.id}`}>Días que no viene (vacaciones, permisos)</label>
            <input className="input" id={`c-${pro.id}`} name="closedDates" defaultValue={pro.closedDates.join(", ")} placeholder="2026-12-24, 2026-12-31" />
          </div>
        </div>
        <div>
          <b style={{ display: "block", marginBottom: 6 }}>Tratamientos que realiza</b>
          <div style={{ display: "grid", gap: 6 }}>
            {treatments.map(t => (
              <label key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                <input type="checkbox" name="treatments" value={t.id} defaultChecked={selected.includes(t.id)} /> {t.name}
              </label>
            ))}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}><input type="checkbox" name="active" defaultChecked={pro.active} /> Recibe reservas online</label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }} title="Su horario es el máximo disponible; no se le ofrecen horas mientras otro profesional tiene turno en el sillón.">
          <input type="checkbox" name="fillsGaps" defaultChecked={pro.fillsGaps} /> Cubre las horas libres del sillón
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }} title="Su horario es solo para sus pacientes: no se ofrece para arriendo.">
          <input type="checkbox" name="protectedShift" defaultChecked={pro.protectedShift} /> Turno protegido (no se arrienda)
        </label>
        <button className="btn btn-primary" disabled={pending} style={{ marginLeft: "auto" }}>{pending ? "Guardando…" : `Guardar ${pro.name}`}</button>
      </div>
      <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
    </form>
  );
}

export function NewProfessionalForm() {
  const [state, action, pending] = useActionState(createProfessional, {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }} key={state?.ok}>
      <div className="field" style={{ flex: "1 1 240px" }}><label htmlFor="np-name">Nombre</label><input className="input" id="np-name" name="name" required placeholder="Ej: Dra. Camila Rojas" /></div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Agregando…" : "Agregar"}</button>
      <p className={`msg ${state?.error ? "err" : "ok"}`} role="status" style={{ width: "100%" }}>{state?.error || state?.ok}</p>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changeOwnPasswordAction, {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 10 }} key={state?.ok}>
      <div className="field"><label htmlFor="cp-c">Clave actual</label><input className="input" id="cp-c" name="current" type="password" autoComplete="current-password" required /></div>
      <div className="field"><label htmlFor="cp-n">Clave nueva</label><input className="input" id="cp-n" name="next" type="password" autoComplete="new-password" minLength={8} required /></div>
      <div className="field"><label htmlFor="cp-r">Repite la clave nueva</label><input className="input" id="cp-r" name="repeat" type="password" autoComplete="new-password" minLength={8} required /></div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Cambiar clave"}</button>
      <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
    </form>
  );
}
