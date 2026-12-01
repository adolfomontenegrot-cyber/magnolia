import Link from "next/link";
import { ConsentTemplateEditor, FormTemplateEditor, IndicationEditor, TemplateActions } from "@/components/TemplateEditor";
import { requireStaff } from "@/lib/auth";
import { consentTemplates, formTemplates, indicationList } from "@/lib/templates-store";

const TABS = [["fichas", "Fichas"], ["consentimientos", "Consentimientos"], ["indicaciones", "Indicaciones"]] as const;

export default async function PlantillasPage({ searchParams }: { searchParams: Promise<{ v?: string; editar?: string; nueva?: string }> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.v) ? sp.v! : "fichas";
  if (user.kind !== "pro") return (
    <>
      <h1>Plantillas</h1>
      <p className="mock-banner">Las plantillas de la ficha clínica las edita un profesional que entra con su propia clave.</p>
    </>
  );
  const [forms, consents, indications] = await Promise.all([formTemplates(true), consentTemplates(true), indicationList()]);
  const editing = sp.editar ? forms.find(f => f.id === sp.editar) : undefined;
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Plantillas</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "72ch" }}>
        Cambia las preguntas de las fichas, los textos de los consentimientos y las indicaciones. Lo ya guardado o firmado no cambia: se sigue viendo como se hizo.
      </p>
      <nav className="tabs" aria-label="Plantillas">
        {TABS.map(([k, l]) => <Link key={k} className="chip" href={`?v=${k}`} aria-pressed={tab === k}>{l}</Link>)}
      </nav>

      {tab === "fichas" && (editing || sp.nueva ? (
        <section className="panel-box">
          <p className="crumbs" style={{ marginBottom: 8 }}><Link href="?v=fichas">Plantillas de ficha</Link> / {editing ? editing.name : "Nueva"}</p>
          <FormTemplateEditor template={editing} isNew={!editing} />
        </section>
      ) : (
        <section className="panel-box">
          <div className="rows">
            {forms.map(f => (
              <div key={f.id} className={f.hidden ? "voided" : undefined}>
                <span><b>{f.name}</b>{f.custom && <small className="muted"> · {f.builtIn ? "modificada" : "creada en el panel"}</small>}
                  <span className="sub" style={{ display: "block" }}>{f.description}</span></span>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <Link className="btn btn-ghost btn-sm" href={`?v=fichas&editar=${f.id}`}>Editar</Link>
                  <TemplateActions kind="form" id={f.id} hidden={f.hidden} custom={f.custom} builtIn={f.builtIn} />
                </span>
              </div>
            ))}
          </div>
          <Link className="btn btn-primary btn-sm" style={{ marginTop: 12 }} href="?v=fichas&nueva=1">Nueva plantilla de ficha</Link>
        </section>
      ))}

      {tab === "consentimientos" && (
        <div style={{ display: "grid", gap: 14 }}>
          {consents.map(c => (
            <details key={c.id} className="panel-box">
              <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <span className={c.hidden ? "voided" : undefined}><b>{c.name}</b>{c.custom && <small className="muted"> · {c.builtIn ? "modificado" : "creado en el panel"}</small>}</span>
                <TemplateActions kind="consent" id={c.id} hidden={c.hidden} custom={c.custom} builtIn={c.builtIn} />
              </summary>
              <div style={{ marginTop: 12 }}><ConsentTemplateEditor template={c} /></div>
            </details>
          ))}
          <section className="panel-box"><h2>Nuevo consentimiento</h2><ConsentTemplateEditor /></section>
        </div>
      )}

      {tab === "indicaciones" && (
        <div style={{ display: "grid", gap: 14 }}>
          {indications.map(i => (
            <details key={i.id} className="panel-box">
              <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <span className={i.hidden ? "voided" : undefined}><b>{i.name}</b>{i.custom && <small className="muted"> · {i.builtIn ? "modificadas" : "creadas en el panel"}</small>}</span>
                <TemplateActions kind="indication" id={i.id} hidden={i.hidden} custom={i.custom} builtIn={i.builtIn} />
              </summary>
              <div style={{ marginTop: 12 }}><IndicationEditor item={i} /></div>
            </details>
          ))}
          <section className="panel-box"><h2>Nuevas indicaciones</h2><IndicationEditor /></section>
        </div>
      )}
    </>
  );
}
