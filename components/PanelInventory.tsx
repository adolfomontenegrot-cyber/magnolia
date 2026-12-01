"use client";
import { useActionState, useState } from "react";
import { moveAction, receiveLotAction, saveProductAction, saveRecipeAction } from "@/app/panel/inventory-actions";
import { keepOnError } from "@/lib/keep-form";

const UNITS = ["ml", "U", "jeringa", "vial", "unidad", "ampolla", "caja"];
const Msg = ({ s }: { s?: { error?: string; ok?: string } }) => <p className={`msg ${s?.error ? "err" : "ok"}`} role="status">{s?.error || s?.ok}</p>;
type P = { id: string; name: string; brand: string; unit: string; unitCost: number; minStock: number; active: boolean };

export function ProductForm({ product }: { product?: P }) {
  const [state, action, pending] = useActionState(saveProductAction.bind(null, product?.id || ""), {});
  const p = product;
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={p ? undefined : state?.ok}>
      <div className="field"><label htmlFor={`pn-${p?.id}`}>Producto</label><input className="input" id={`pn-${p?.id}`} name="name" required defaultValue={p?.name} placeholder="Ej: Juvederm Volift" /></div>
      <div className="field"><label htmlFor={`pb-${p?.id}`}>Marca / laboratorio</label><input className="input" id={`pb-${p?.id}`} name="brand" defaultValue={p?.brand} placeholder="Ej: Allergan" /></div>
      <div className="field"><label htmlFor={`pu-${p?.id}`}>Se cuenta en</label>
        <select className="select" id={`pu-${p?.id}`} name="unit" defaultValue={p?.unit || "ml"}>{UNITS.map(u => <option key={u}>{u}</option>)}</select>
      </div>
      <div className="field"><label htmlFor={`pc-${p?.id}`}>Costo por unidad</label><input className="input" id={`pc-${p?.id}`} name="unitCost" inputMode="numeric" defaultValue={p?.unitCost || ""} placeholder="$ por ml, U, vial…" /></div>
      <div className="field"><label htmlFor={`pm-${p?.id}`}>Avisar cuando queden</label><input className="input" id={`pm-${p?.id}`} name="minStock" inputMode="decimal" defaultValue={p?.minStock || ""} placeholder="Ej: 2" /></div>
      {p && <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}><input type="checkbox" name="active" defaultChecked={p.active} /> En uso</label>}
      <div className="full" style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-primary btn-sm" disabled={pending}>{p ? "Guardar" : "Agregar producto"}</button><Msg s={state} />
      </div>
    </form>
  );
}

export function LotForm({ products, today }: { products: { id: string; name: string; unit: string; unitCost: number }[]; today: string }) {
  const [state, action, pending] = useActionState(receiveLotAction, {});
  const [pid, setPid] = useState(products[0]?.id || "");
  const p = products.find(x => x.id === pid);
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      <div className="field full"><label htmlFor="lt-p">Producto</label>
        <select className="select" id="lt-p" name="productId" value={pid} onChange={e => setPid(e.target.value)}>{products.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="lt-l">N° de lote</label><input className="input" id="lt-l" name="lot" required /></div>
      <div className="field"><label htmlFor="lt-e">Vence</label><input className="input" id="lt-e" name="expires" type="date" /></div>
      <div className="field"><label htmlFor="lt-q">Cantidad que llegó ({p?.unit})</label><input className="input" id="lt-q" name="qty" inputMode="decimal" required /></div>
      <div className="field"><label htmlFor="lt-c">Costo por {p?.unit}</label><input className="input" id="lt-c" name="unitCost" inputMode="numeric" key={pid} defaultValue={p?.unitCost || ""} /></div>
      <div className="field"><label htmlFor="lt-s">Proveedor</label><input className="input" id="lt-s" name="supplier" /></div>
      <div className="field"><label htmlFor="lt-r">Fecha de ingreso</label><input className="input" id="lt-r" name="receivedOn" type="date" defaultValue={today} /></div>
      <div className="full" style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-primary btn-sm" disabled={pending || !products.length}>Ingresar lote</button><Msg s={state} />
      </div>
    </form>
  );
}

export function MoveForm({ lots }: { lots: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(moveAction, {});
  const [reason, setReason] = useState("uso");
  return (
    <form onSubmit={keepOnError(action)} className="form-grid" key={state?.ok}>
      <div className="field full"><label htmlFor="mv-l">Lote</label>
        <select className="select" id="mv-l" name="lotId">{lots.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="mv-r">Motivo</label>
        <select className="select" id="mv-r" name="reason" value={reason} onChange={e => setReason(e.target.value)}>
          <option value="uso">Uso sin ficha</option><option value="vencido">Vencido o dañado</option><option value="ajuste">Corrección de stock</option>
        </select>
      </div>
      <div className="field"><label htmlFor="mv-q">Cantidad</label><input className="input" id="mv-q" name="qty" inputMode="decimal" required placeholder={reason === "ajuste" ? "-1 resta, 2 suma" : ""} /></div>
      <div className="field full"><label htmlFor="mv-n">Nota</label><input className="input" id="mv-n" name="note" /></div>
      <div className="full" style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-ghost btn-sm" disabled={pending || !lots.length}>Anotar</button><Msg s={state} />
      </div>
    </form>
  );
}

export function RecipeForm({ treatmentId, products, items }: { treatmentId: string; products: { id: string; name: string; unit: string }[]; items: { productId: string; qty: number }[] }) {
  const [state, action, pending] = useActionState(saveRecipeAction.bind(null, treatmentId), {});
  const [rows, setRows] = useState(items.length ? items : [{ productId: "", qty: 0 }]);
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 6 }}>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 90px auto", gap: 6, alignItems: "center" }}>
          <select className="select" name="productId" defaultValue={r.productId} aria-label="Producto">
            <option value="">—</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
          </select>
          <input className="input" name="qty" inputMode="decimal" defaultValue={r.qty || ""} placeholder="Cant." aria-label="Cantidad" />
          <button type="button" className="linkbtn danger" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label="Quitar">×</button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button type="button" className="linkbtn" onClick={() => setRows(rs => [...rs, { productId: "", qty: 0 }])}>+ Insumo</button>
        <button className="btn btn-ghost btn-sm" disabled={pending}>Guardar receta</button><Msg s={state} />
      </div>
    </form>
  );
}
