import { FaceZones } from "@/components/ClinicalForms";
import { formTemplate } from "@/lib/templates-store";
import type { ClinicalForm, FormValue } from "@/lib/records";

type Rows = { zona: string; producto: string; cantidad: string; lote: string; obs: string }[];
const fmtDate = (d: string) => d.split("-").reverse().join("-");

/** Muestra una ficha guardada tal como quedó (para leer o imprimir). */
export async function FormView({ form }: { form: ClinicalForm }) {
  const t = form.template || await formTemplate(form.type);
  if (!t) return null;
  const v = (k: string): FormValue | undefined => form.data[k];
  return (
    <div style={{ display: "grid", gap: 18 }}>
      {t.sections.map(sec => (
        <section key={sec.title}>
          <h3 className="tag" style={{ marginBottom: 8 }}>{sec.title}</h3>
          <dl className="fview">
            {sec.fields.map(f => {
              const val = v(f.key);
              if (f.type === "yesno") {
                const d = v(`${f.key}__detalle`);
                return <div key={f.key} className={val === "si" && f.alert ? "warn" : undefined}><dt>{f.label}</dt><dd>{val === "si" ? `Sí${d ? `: ${d}` : ""}` : val === "no" ? "No" : "—"}</dd></div>;
              }
              if (f.type === "zones") return <div key={f.key} className="wide"><dt>{f.label}</dt><dd>{Array.isArray(val) && val.length ? <FaceZones selected={val as string[]} readOnly /> : "—"}</dd></div>;
              if (f.type === "products") {
                const rows = (Array.isArray(val) ? val : []) as Rows;
                return <div key={f.key} className="wide"><dt>{f.label}</dt><dd>{rows.length ? (
                  <table className="tbl" style={{ minWidth: 0 }}><thead><tr><th>Zona</th><th>Producto</th><th>Cantidad</th><th>Lote</th><th>Obs.</th></tr></thead>
                    <tbody>{rows.map((r, i) => <tr key={i}><td>{r.zona}</td><td>{r.producto}</td><td>{r.cantidad}</td><td>{r.lote}</td><td>{r.obs}</td></tr>)}</tbody></table>
                ) : "—"}</dd></div>;
              }
              if (f.type === "signature") return <div key={f.key} className="wide"><dt>{f.label}</dt><dd>{typeof val === "string" && val ? (
                <>{f.declaration && <p style={{ margin: "0 0 4px", fontSize: 13 }}>{f.declaration}</p>}{/* eslint-disable-next-line @next/next/no-img-element */}<img className="sig-img" src={val} alt={f.label} /></>
              ) : "Sin firma"}</dd></div>;
              const text = typeof val === "string" ? (f.type === "date" ? fmtDate(val) : val) : "";
              return <div key={f.key} className={f.type === "textarea" ? "wide" : undefined}><dt>{f.label}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{text || "—"}</dd></div>;
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
