import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { usageCostBetween } from "@/lib/inventory";
import { listProfessionals } from "@/lib/db";
import { linkPendingBookings, METHODS, paymentsBetween } from "@/lib/records";
import { clp, todayCL } from "@/lib/time";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const fmt = (d: string) => d.split("-").reverse().join("-");

export default async function VentasPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string; p?: string }> }) {
  const sp = await searchParams;
  const user = await requireAdmin();
  await linkPendingBookings();
  const today = todayCL();
  const y = Number(sp.y) || Number(today.slice(0, 4));
  const m = Math.min(12, Math.max(1, Number(sp.m) || Number(today.slice(5, 7))));
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const to = `${y}-${String(m).padStart(2, "0")}-31`;
  const pros = await listProfessionals();
  const pro = pros.some(p => p.id === sp.p) ? sp.p! : "";
  const [rows, used] = await Promise.all([
    paymentsBetween(from, to, pro),
    user.kind === "admin" && !pro ? usageCostBetween(from, to) : Promise.resolve(null),
  ]);
  const valid = rows.filter(r => !r.voidedAt);
  const total = valid.reduce((s, r) => s + r.amount, 0);
  const byMethod = Object.entries(valid.reduce<Record<string, number>>((a, r) => ({ ...a, [r.method]: (a[r.method] || 0) + r.amount }), {}));
  const byPro = user.kind === "admin" && !pro ? pros.map(p => ({ name: p.name, total: valid.filter(r => r.professionalId === p.id).reduce((s, r) => s + r.amount, 0) })).filter(x => x.total) : [];
  const proName = (id: string) => pros.find(p => p.id === id)?.name || "—";
  const years = Array.from({ length: 4 }, (_, i) => Number(today.slice(0, 4)) - i);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>Ventas</h1>
        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select className="select" name="y" defaultValue={y} style={{ width: "auto" }} aria-label="Año">{years.map(v => <option key={v} value={v}>{v}</option>)}</select>
          <select className="select" name="m" defaultValue={m} style={{ width: "auto" }} aria-label="Mes">{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          {user.kind === "admin" && (
            <select className="select" name="p" defaultValue={pro} style={{ width: "auto" }} aria-label="Profesional">
              <option value="">Todos</option>{pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <button className="btn btn-ghost btn-sm">Ver</button>
        </form>
      </div>
      <div className="stats">
        <div><span>Total {MONTHS[m - 1].toLowerCase()}</span><strong>{clp(total)}</strong></div>
        <div><span>Pagos</span><strong>{valid.length}</strong></div>
        {byMethod.slice(0, 2).map(([k, v]) => <div key={k}><span>{METHODS[k] || k}</span><strong>{clp(v)}</strong></div>)}
      </div>
      {(byMethod.length > 2 || byPro.length > 0) && (
        <p className="muted" style={{ marginTop: -10 }}>
          {byMethod.slice(2).map(([k, v]) => `${METHODS[k] || k}: ${clp(v)}`).join(" · ")}
          {byPro.length > 0 && <>{byMethod.length > 2 && " · "}Por profesional: {byPro.map(x => `${x.name} ${clp(x.total)}`).join(" · ")}</>}
        </p>
      )}
      {used && (
        <section className="panel-box" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 22 }}>Margen de {MONTHS[m - 1].toLowerCase()}</h2>
          <div className="stats" style={{ gridTemplateColumns: "repeat(3, 1fr)", marginBottom: 10 }}>
            <div><span>Ventas</span><strong>{clp(total)}</strong></div>
            <div><span>Insumos usados</span><strong>{clp(used.total)}</strong></div>
            <div><span>Margen</span><strong>{clp(total - used.total)}</strong></div>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {used.byProduct.length ? used.byProduct.map(x => `${x.name}: ${x.qty} ${x.unit} (${clp(x.cost)})`).join(" · ") : "Aún no hay insumos descontados este mes. Se cuentan los lotes anotados en las fichas y los usos registrados en Inventario."}
            {" "}No incluye arriendo, sueldos ni otros gastos.
          </p>
        </section>
      )}
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 720 }}>
          <thead><tr><th>Paciente</th><th>Concepto</th><th style={{ textAlign: "right" }}>Valor</th><th>Comprobante</th><th>Medio de pago</th><th>Fecha</th>{!pro && <th>Profesional</th>}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>No hay ventas este mes.</td></tr>}
            {rows.map(r => (
              <tr key={r.id} className={r.voidedAt ? "voided" : undefined}>
                <td className="name"><Link href={`/panel/pacientes/${r.patientId}`}>{r.patientName}</Link></td>
                <td>{r.concept}</td>
                <td style={{ textAlign: "right" }}>{clp(r.amount)}</td>
                <td>{r.receipt}{r.voidedAt && " (anulado)"}</td>
                <td>{METHODS[r.method] || r.method}</td>
                <td>{fmt(r.date)}</td>
                {!pro && <td>{proName(r.professionalId)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 12 }}>El n° de comprobante es interno de Magnolia Derm; no reemplaza la boleta del SII.</p>
    </>
  );
}
