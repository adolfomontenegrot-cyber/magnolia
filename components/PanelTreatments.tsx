"use client";
import { useActionState, useState, useTransition } from "react";
import { createTreatment, setTreatmentPhoto, updateTreatment } from "@/app/panel/actions";
import { ROOM_LABEL, photoUrl, type RoomType } from "@/lib/catalog";
import { keepOnError } from "@/lib/keep-form";

type Row = { id: string; name: string; cat: string; price: number; was: number; duration: number; badge: string; active: boolean; photo: string; room: RoomType };

/** Foto del tratamiento: se ve en el carrusel de la portada. Se sube al elegirla, sin botón extra. */
function TreatmentPhoto({ t }: { t: Row }) {
  const [photo, setPhoto] = useState(t.photo);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const send = (fd: FormData) => start(async () => {
    const r = await setTreatmentPhoto(t.id, fd);
    setError(r.error || "");
    if (!r.error) setPhoto(r.photo || "");
  });
  return (
    <div className="tr-photo">
      <label title={photo ? "Cambiar foto" : "Subir foto"} aria-label={`${photo ? "Cambiar" : "Subir"} foto de ${t.name}`}>
        {photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={photoUrl(photo)} alt="" />
          : <span>{pending ? "…" : "+ Foto"}</span>}
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={pending}
          onChange={e => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.set("photo", f); send(fd); e.target.value = ""; }} />
      </label>
      {photo && !pending && (
        <button type="button" className="linkbtn" onClick={() => { const fd = new FormData(); fd.set("remove", "1"); send(fd); }}>Quitar</button>
      )}
      {error && <small className="msg err">{error}</small>}
    </div>
  );
}

export function TreatmentRow({ t }: { t: Row }) {
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const formId = `tr-${t.id}`;
  return (
    <tr onChange={() => { setDirty(true); setSaved(false); }}>
      <td><TreatmentPhoto t={t} /></td>
      <td><div className="name">{t.name}</div><div className="sub">{t.cat}</div></td>
      <td>
        <select className="select" form={formId} name="room" defaultValue={t.room} aria-label={`Espacio de ${t.name}`} style={{ minWidth: 155 }}>
          <option value="sala">{ROOM_LABEL.sala}</option>
          <option value="pabellon">{ROOM_LABEL.pabellon}</option>
        </select>
      </td>
      <td><input className="input" form={formId} name="price" type="number" min={0} step={1000} defaultValue={t.price} aria-label={`Precio de ${t.name}`} /></td>
      <td><input className="input" form={formId} name="was" type="number" min={0} step={1000} defaultValue={t.was || ""} placeholder="—" aria-label={`Precio antes de ${t.name}`} /></td>
      <td><input className="input" form={formId} name="duration" type="number" min={10} step={5} defaultValue={t.duration} aria-label={`Duración de ${t.name}`} style={{ width: 80 }} /></td>
      <td><input className="input" form={formId} name="badge" defaultValue={t.badge} placeholder="Ej: Más pedido" aria-label={`Etiqueta de ${t.name}`} style={{ width: 140 }} /></td>
      <td><input form={formId} name="active" type="checkbox" defaultChecked={t.active} aria-label={`${t.name} visible en la web`} /></td>
      <td>
        <form id={formId} action={fd => start(async () => { await updateTreatment(t.id, fd); setDirty(false); setSaved(true); })}>
          <button className="btn btn-ghost btn-sm" disabled={!dirty || pending}>{pending ? "Guardando…" : saved ? "Guardado ✓" : "Guardar"}</button>
        </form>
      </td>
    </tr>
  );
}

export function NewTreatmentForm({ cats }: { cats: Record<string, string> }) {
  const [state, action, pending] = useActionState(createTreatment, {});
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      <div className="field"><label htmlFor="nt-name">Nombre</label><input className="input" id="nt-name" name="name" required placeholder="Ej: Bioestimulador de colágeno" /></div>
      <div className="field"><label htmlFor="nt-cat">Categoría</label>
        <select className="select" id="nt-cat" name="cat">{Object.entries(cats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="nt-room">Espacio de procedimiento</label>
        <select className="select" id="nt-room" name="room" defaultValue="sala">
          <option value="sala">{ROOM_LABEL.sala}</option>
          <option value="pabellon">{ROOM_LABEL.pabellon}</option>
        </select>
      </div>
      <div className="field"><label htmlFor="nt-price">Precio (CLP)</label><input className="input" id="nt-price" name="price" type="number" min={0} step={1000} required /></div>
      <div className="field"><label htmlFor="nt-dur">Duración (min)</label><input className="input" id="nt-dur" name="duration" type="number" min={10} step={5} defaultValue={30} /></div>
      <div className="field full"><label htmlFor="nt-desc">Descripción corta</label><input className="input" id="nt-desc" name="description" placeholder="Qué corrige y cómo se ve el resultado" /></div>
      <div className="field full"><label htmlFor="nt-specs">Datos (separados por coma)</label><input className="input" id="nt-specs" name="specs" placeholder="30 min, 1 ml, 12 meses" /></div>
      <div className="full" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Agregando…" : "Agregar a la web"}</button>
        <p className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</p>
      </div>
    </form>
  );
}
