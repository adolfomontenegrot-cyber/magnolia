import Link from "next/link";
import { LotForm, MoveForm, ProductForm, RecipeForm } from "@/components/PanelInventory";
import { requireAdmin } from "@/lib/auth";
import { listTreatments } from "@/lib/db";
import { allRecipes, inventoryAlerts, listLots, listProducts, lotUsage, recipeCost } from "@/lib/inventory";
import { linkPendingBookings } from "@/lib/records";
import { clp, todayCL } from "@/lib/time";

const fmt = (d: string) => d ? d.split("-").reverse().join("-") : "—";
const TABS = [["stock", "Stock"], ["lotes", "Buscar lote"], ["recetas", "Recetas de insumos"], ["costos", "Costo y margen"]] as const;

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ v?: string; lote?: string }> }) {
  await requireAdmin();
  await linkPendingBookings();
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.v) ? sp.v! : "stock";
  const today = todayCL();
  const [products, lots, { low, expiring }, treatments, recipes] = await Promise.all([
    listProducts(),
    listLots({ withStock: true }),
    inventoryAlerts(),
    listTreatments(),
    allRecipes(),
  ]);
  const pOpts = products.filter(p => p.active).map(p => ({ id: p.id, name: p.name, unit: p.unit, unitCost: p.unitCost }));

  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Inventario</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "72ch" }}>Productos, lotes y vencimientos. Cuando la profesional anota un lote en el plan de tratamiento o en el registro de evolución, se descuenta solo del stock.</p>
      {(low.length > 0 || expiring.length > 0) && (
        <div className="alerts">
          <b>Revisar</b>
          {low.map(p => <span key={p.id}>Queda poco {p.name}: {p.stock} {p.unit}</span>)}
          {expiring.map(l => <span key={l.id}>{l.productName} lote {l.lot} vence el {fmt(l.expires)} ({l.stock} {l.unit})</span>)}
        </div>
      )}
      <nav className="tabs" aria-label="Inventario">
        {TABS.map(([k, l]) => <Link key={k} className="chip" href={`?v=${k}`} aria-pressed={tab === k}>{l}</Link>)}
      </nav>

      {tab === "stock" && (
        <div style={{ display: "grid", gap: 24 }}>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 640 }}>
            <thead><tr><th>Producto</th><th>Stock</th><th>Mínimo</th><th style={{ textAlign: "right" }}>Costo / unidad</th><th>Lotes con stock</th></tr></thead>
            <tbody>
              {products.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 24 }}>Aún no hay productos. Agrega el primero abajo.</td></tr>}
              {products.map(p => (
                <tr key={p.id} className={p.active ? undefined : "voided"}>
                  <td className="name">{p.name}<div className="sub">{p.brand}</div></td>
                  <td style={{ color: p.minStock > 0 && p.stock <= p.minStock ? "var(--danger)" : undefined, fontWeight: 600 }}>{p.stock} {p.unit}</td>
                  <td>{p.minStock ? `${p.minStock} ${p.unit}` : "—"}</td>
                  <td style={{ textAlign: "right" }}>{p.unitCost ? clp(p.unitCost) : "—"}</td>
                  <td className="sub">{lots.filter(l => l.productId === p.id).map(l => `${l.lot} (${l.stock}${l.expires ? `, vence ${fmt(l.expires)}` : ""})`).join(" · ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="agenda" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <section className="panel-box"><h2>Ingresar lote</h2>{pOpts.length ? <LotForm products={pOpts} today={today} /> : <p className="muted">Primero agrega un producto.</p>}</section>
            <section className="panel-box"><h2>Uso, vencido o corrección</h2><MoveForm lots={lots.map(l => ({ id: l.id, label: `${l.productName} · lote ${l.lot} · quedan ${l.stock} ${l.unit}` }))} /></section>
          </div>
          <section className="panel-box"><h2>Agregar producto</h2><ProductForm /></section>
          {products.length > 0 && (
            <details className="panel-box"><summary style={{ cursor: "pointer", fontWeight: 600 }}>Editar productos</summary>
              <div style={{ display: "grid", gap: 18, marginTop: 14 }}>{products.map(p => <div key={p.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}><ProductForm product={p} /></div>)}</div>
            </details>
          )}
        </div>
      )}

      {tab === "lotes" && <LotSearch code={sp.lote || ""} />}

      {tab === "recetas" && (
        <div style={{ display: "grid", gap: 14 }}>
          <p className="muted" style={{ margin: 0 }}>Cuánto insumo gasta normalmente cada tratamiento. Sirve para calcular su costo y margen.</p>
          {!products.length && <p className="mock-banner">Primero agrega los productos en la pestaña Stock.</p>}
          {products.length > 0 && treatments.map(t => (
            <section key={t.id} className="panel-box">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <b>{t.name}</b><span className="muted">Costo insumos: {clp(recipeCost(recipes[t.id] || [], products))} · precio {clp(t.price)}</span>
              </div>
              <RecipeForm treatmentId={t.id} products={pOpts} items={recipes[t.id] || []} />
            </section>
          ))}
        </div>
      )}

      {tab === "costos" && (
        <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 640 }}>
          <thead><tr><th>Tratamiento</th><th style={{ textAlign: "right" }}>Precio</th><th style={{ textAlign: "right" }}>Costo insumos</th><th style={{ textAlign: "right" }}>Margen</th><th style={{ textAlign: "right" }}>%</th></tr></thead>
          <tbody>
            {treatments.map(t => {
              const cost = recipeCost(recipes[t.id] || [], products), m = t.price - cost;
              return (
                <tr key={t.id}>
                  <td className="name">{t.name}{!recipes[t.id]?.length && <div className="sub">Sin receta de insumos</div>}</td>
                  <td style={{ textAlign: "right" }}>{clp(t.price)}</td>
                  <td style={{ textAlign: "right" }}>{recipes[t.id]?.length ? clp(cost) : "—"}</td>
                  <td style={{ textAlign: "right", fontWeight: 600 }}>{recipes[t.id]?.length ? clp(m) : "—"}</td>
                  <td style={{ textAlign: "right" }}>{recipes[t.id]?.length && t.price ? `${Math.round((m / t.price) * 100)}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted" style={{ padding: "0 12px", fontSize: 12 }}>El margen del mes, con lo que de verdad se usó, está en Ventas.</p></div>
      )}
    </>
  );
}

async function LotSearch({ code }: { code: string }) {
  const r = code ? await lotUsage(code) : null;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <form method="get" style={{ display: "flex", gap: 8, maxWidth: 480 }}>
        <input type="hidden" name="v" value="lotes" />
        <input className="input" name="lote" defaultValue={code} placeholder="N° de lote" aria-label="N° de lote" />
        <button className="btn btn-primary">Buscar</button>
      </form>
      {r && !r.lot && <p className="muted">No hay un lote “{code}” en el inventario.</p>}
      {r?.lot && (
        <section className="panel-box">
          <h2>{r.lot.productName} · lote {r.lot.lot}</h2>
          <p className="muted" style={{ marginTop: 0 }}>Ingresó el {fmt(r.lot.receivedOn)}{r.lot.supplier && ` de ${r.lot.supplier}`} · vence {fmt(r.lot.expires)} · quedan {r.lot.stock} {r.lot.unit}</p>
          {r.uses.length === 0 ? <p className="muted">Aún no se usa en pacientes.</p> : (
            <div className="rows">{r.uses.map((u, i) => (
              <div key={i}><span>{u.patientId ? <Link href={`/panel/pacientes/${u.patientId}`}><b>{u.patientName}</b></Link> : <b>Uso sin ficha</b>}
                <span className="sub" style={{ display: "block" }}>{fmt(u.date)} · {u.qty} {r.lot!.unit} · {u.createdBy}</span></span></div>
            ))}</div>
          )}
        </section>
      )}
    </div>
  );
}
