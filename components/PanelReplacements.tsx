"use client";
import { useState, useTransition } from "react";
import { assignReplacement, dismissReplacement } from "@/app/panel/actions";

export type ReplacementView = {
  id: string; status: string; title: string; detail: string;
  candidates: { id: string; name: string; answer: string }[];
};

/** Reemplazos pendientes: quién no puede, a quién se le preguntó y botones para asignar directo. */
export default function PanelReplacements({ items }: { items: ReplacementView[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  if (!items.length) return null;
  return (
    <section className="panel-box" style={{ marginBottom: 18, borderColor: "var(--sand)" }}>
      <h2 style={{ marginTop: 0 }}>Reemplazos pendientes</h2>
      {items.map(r => (
        <div key={r.id} style={{ borderTop: "1px solid var(--line)", padding: "12px 0", display: "grid", gap: 8 }}>
          <div><b>{r.title}</b><div className="muted" style={{ fontSize: 13 }}>{r.detail}</div></div>
          {r.candidates.length > 0 ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {r.candidates.map(c => (
                <button key={c.id} className="btn btn-ghost btn-sm" disabled={pending || c.answer === "no"}
                  onClick={() => start(async () => { const res = await assignReplacement(r.id, c.id); setError(res.error || ""); })}>
                  Asignar a {c.name}{c.answer === "no" ? " (dijo que no)" : ""}
                </button>
              ))}
              <button className="linkbtn" disabled={pending} onClick={() => start(() => dismissReplacement(r.id))}>Ya lo resolvimos</button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span className="pill alerta">Nadie disponible: contactar a la paciente</span>
              <button className="linkbtn" disabled={pending} onClick={() => start(() => dismissReplacement(r.id))}>Ya lo resolvimos</button>
            </div>
          )}
        </div>
      ))}
      {error && <p className="msg err" role="alert">{error}</p>}
    </section>
  );
}
