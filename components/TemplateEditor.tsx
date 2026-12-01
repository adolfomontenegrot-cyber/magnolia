"use client";
import { useActionState, useState, useTransition } from "react";
import {
  hideTemplateAction, restoreTemplateAction, saveConsentTemplateAction, saveFormTemplateAction, saveIndicationAction,
} from "@/app/panel/template-actions";
import type { Field, FormTemplate } from "@/lib/clinical-templates";
import { keepOnError } from "@/lib/keep-form";

const Msg = ({ s }: { s?: { error?: string; ok?: string } }) => <p className={`msg ${s?.error ? "err" : "ok"}`} role="status">{s?.error || s?.ok}</p>;
const TYPE_LABEL: Record<string, string> = {
  text: "Texto corto", textarea: "Texto largo", date: "Fecha", number: "Número", yesno: "Sí / No", select: "Lista de opciones",
  zones: "Zonas del rostro", products: "Tabla producto / lote", signature: "Firma",
};
type EField = Field & { options?: string[]; alert?: string; detail?: string; who?: "paciente" | "profesional"; declaration?: string };
type ESection = { title: string; fields: EField[] };

/* Editor de una plantilla de ficha: secciones y campos, con subir/bajar y quitar. */
export function FormTemplateEditor({ template, isNew }: { template?: FormTemplate; isNew?: boolean }) {
  const [state, action, pending] = useActionState(saveFormTemplateAction.bind(null, isNew ? "" : template?.id || ""), {});
  const [name, setName] = useState(template?.name || "");
  const [description, setDescription] = useState(template?.description || "");
  const [sections, setSections] = useState<ESection[]>((template?.sections as ESection[]) || [{ title: "Datos", fields: [{ key: "", label: "", type: "text" } as EField] }]);

  const updS = (si: number, patch: Partial<ESection>) => setSections(ss => ss.map((s, i) => i === si ? { ...s, ...patch } : s));
  const updF = (si: number, fi: number, patch: Partial<EField>) => updS(si, { fields: sections[si].fields.map((f, i) => i === fi ? ({ ...f, ...patch } as EField) : f) });
  const move = <T,>(arr: T[], i: number, d: number) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 14 }}>
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="template" value={JSON.stringify({ name, description, sections })} />
      <div className="form-grid">
        <div className="field"><label>Nombre de la ficha</label><input className="input" value={name} onChange={e => setName(e.target.value)} required /></div>
        <div className="field"><label>Para qué sirve</label><input className="input" value={description} onChange={e => setDescription(e.target.value)} /></div>
      </div>
      {sections.map((s, si) => (
        <section key={si} className="tpl-section">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input className="input" value={s.title} onChange={e => updS(si, { title: e.target.value })} aria-label="Título de la sección" style={{ fontWeight: 600 }} />
            <button type="button" className="linkbtn" onClick={() => setSections(ss => move(ss, si, -1))} aria-label="Subir sección">↑</button>
            <button type="button" className="linkbtn" onClick={() => setSections(ss => move(ss, si, 1))} aria-label="Bajar sección">↓</button>
            <button type="button" className="linkbtn danger" onClick={() => setSections(ss => ss.filter((_, i) => i !== si))}>Quitar sección</button>
          </div>
          {s.fields.map((f, fi) => (
            <div key={fi} className="tpl-field">
              <input className="input" value={f.label} onChange={e => updF(si, fi, { label: e.target.value })} placeholder="Pregunta o campo" aria-label="Campo" />
              <select className="select" value={f.type} onChange={e => updF(si, fi, { type: e.target.value as EField["type"] })} aria-label="Tipo">
                {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <span style={{ display: "flex", gap: 2 }}>
                <button type="button" className="linkbtn" onClick={() => updS(si, { fields: move(s.fields, fi, -1) })} aria-label="Subir">↑</button>
                <button type="button" className="linkbtn" onClick={() => updS(si, { fields: move(s.fields, fi, 1) })} aria-label="Bajar">↓</button>
                <button type="button" className="linkbtn danger" onClick={() => updS(si, { fields: s.fields.filter((_, i) => i !== fi) })} aria-label="Quitar">×</button>
              </span>
              {f.type === "select" && <input className="input tpl-extra" value={(f.options || []).join(", ")} onChange={e => updF(si, fi, { options: e.target.value.split(",").map(o => o.trimStart()) })} placeholder="Opciones separadas por coma" aria-label="Opciones" />}
              {f.type === "yesno" && <input className="input tpl-extra" value={f.alert || ""} onChange={e => updF(si, fi, { alert: e.target.value })} placeholder="Si responden Sí, mostrar alerta en rojo (opcional): ej. Alergia al látex" aria-label="Alerta" />}
              {f.type === "signature" && (
                <span className="tpl-extra" style={{ display: "flex", gap: 6 }}>
                  <select className="select" style={{ width: "auto" }} value={f.who || "paciente"} onChange={e => updF(si, fi, { who: e.target.value as "paciente" | "profesional" })} aria-label="Quién firma"><option value="paciente">Firma el paciente</option><option value="profesional">Firma la profesional</option></select>
                  <input className="input" value={f.declaration || ""} onChange={e => updF(si, fi, { declaration: e.target.value })} placeholder="Texto que acepta al firmar (opcional)" aria-label="Declaración" />
                </span>
              )}
            </div>
          ))}
          <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => updS(si, { fields: [...s.fields, { key: "", label: "", type: "text" } as EField] })}>+ Campo</button>
        </section>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }} onClick={() => setSections(ss => [...ss, { title: "Nueva sección", fields: [{ key: "", label: "", type: "text" } as EField] }])}>+ Sección</button>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar plantilla"}</button><Msg s={state} />
      </div>
    </form>
  );
}

export function ConsentTemplateEditor({ template }: { template?: { id: string; name: string; body: string } }) {
  const [state, action, pending] = useActionState(saveConsentTemplateAction.bind(null, template?.id || ""), {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 10 }} key={template ? undefined : state?.ok}>
      <div className="field"><label>Nombre</label><input className="input" name="name" defaultValue={template?.name} required placeholder="Ej: Hilos tensores" /></div>
      <div className="field"><label>Texto que lee y firma el paciente</label><textarea className="input" name="body" rows={12} defaultValue={template?.body} required /></div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><button className="btn btn-primary btn-sm" disabled={pending}>Guardar</button><Msg s={state} /></div>
    </form>
  );
}

export function IndicationEditor({ item }: { item?: { id: string; name: string; text: string } }) {
  const [state, action, pending] = useActionState(saveIndicationAction.bind(null, item?.id || ""), {});
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 10 }} key={item ? undefined : state?.ok}>
      <div className="field"><label>Nombre</label><input className="input" name="name" defaultValue={item?.name} required placeholder="Ej: Hilos tensores" /></div>
      <div className="field"><label>Indicaciones</label><textarea className="input" name="text" rows={7} defaultValue={item?.text} required /></div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><button className="btn btn-primary btn-sm" disabled={pending}>Guardar</button><Msg s={state} /></div>
    </form>
  );
}

export function TemplateActions({ kind, id, hidden, custom, builtIn }: { kind: "form" | "consent" | "indication"; id: string; hidden: boolean; custom: boolean; builtIn: boolean }) {
  const [pending, start] = useTransition();
  return (
    <span style={{ display: "flex", gap: 10, fontSize: 13 }}>
      <button className="linkbtn" disabled={pending} onClick={() => start(() => hideTemplateAction(kind, id, !hidden))}>{hidden ? "Volver a usar" : "Dejar de usar"}</button>
      {builtIn && custom && <button className="linkbtn" disabled={pending} onClick={() => start(() => restoreTemplateAction(kind, id))}>Restaurar original</button>}
    </span>
  );
}
