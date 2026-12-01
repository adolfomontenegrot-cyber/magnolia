import "server-only";
import crypto from "node:crypto";
import { ensureDb } from "./db";
import { pgAll, pgOne, pgRun, pgTransaction } from "./pg";
import { addDays, todayCL } from "./time";

// Inventario: productos, lotes (con vencimiento y costo), movimientos de stock y recetas de insumos por tratamiento.
// El stock de cada lote es la suma de sus movimientos (ingreso +, uso −, ajuste ±).

type Row = Record<string, unknown>;
const S = (v: unknown) => String(v ?? "");
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
export const UNITS = ["ml", "U", "jeringa", "vial", "unidad", "ampolla", "caja"];

/** "1 ml" → 1 · "0,5" → 0.5 · "20U" → 20 */
export const parseQty = (s: string) => {
  const m = String(s).replace(",", ".").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
};

/* Productos */
export type Product = { id: string; name: string; brand: string; unit: string; unitCost: number; minStock: number; active: boolean; stock: number };
const toProduct = (r: Row): Product => ({
  id: S(r.id), name: S(r.name), brand: S(r.brand), unit: S(r.unit), unitCost: Number(r.unit_cost), minStock: Number(r.min_stock), active: !!r.active,
  stock: Math.round(Number(r.stock ?? 0) * 100) / 100,
});
const PRODUCT_SELECT = "SELECT p.*, (SELECT COALESCE(SUM(qty),0) FROM stock_moves m WHERE m.product_id = p.id) AS stock FROM products p";
export async function listProducts(): Promise<Product[]> {
  await ensureDb();
  return (await pgAll(`${PRODUCT_SELECT} ORDER BY p.active DESC, p.name`)).map(toProduct);
}
export async function getProduct(id: string): Promise<Product | null> {
  await ensureDb();
  const r = await pgOne(`${PRODUCT_SELECT} WHERE p.id = ?`, [id]);
  return r ? toProduct(r) : null;
}
export async function saveProduct(p: Omit<Product, "stock" | "id"> & { id?: string }): Promise<string> {
  await ensureDb();
  const id = p.id || uid();
  await pgRun(
    `INSERT INTO products (id,name,brand,unit,unit_cost,min_stock,active,created_at) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, brand=excluded.brand, unit=excluded.unit, unit_cost=excluded.unit_cost, min_stock=excluded.min_stock, active=excluded.active`,
    [id, p.name, p.brand, p.unit, p.unitCost, p.minStock, p.active ? 1 : 0, now()],
  );
  return id;
}

/* Lotes */
export type Lot = { id: string; productId: string; productName: string; unit: string; lot: string; expires: string; receivedOn: string; supplier: string; unitCost: number; stock: number };
const LOT_SELECT = `SELECT l.*, p.name AS product_name, p.unit, (SELECT COALESCE(SUM(qty),0) FROM stock_moves m WHERE m.lot_id = l.id) AS stock
  FROM lots l JOIN products p ON p.id = l.product_id`;
const toLot = (r: Row): Lot => ({
  id: S(r.id), productId: S(r.product_id), productName: S(r.product_name), unit: S(r.unit), lot: S(r.lot), expires: S(r.expires),
  receivedOn: S(r.received_on), supplier: S(r.supplier), unitCost: Number(r.unit_cost), stock: Math.round(Number(r.stock ?? 0) * 100) / 100,
});
export async function listLots(opts: { withStock?: boolean; productId?: string } = {}): Promise<Lot[]> {
  await ensureDb();
  const where = [opts.productId ? "l.product_id = ?" : "", opts.withStock ? "(SELECT COALESCE(SUM(qty),0) FROM stock_moves m WHERE m.lot_id = l.id) > 0" : ""].filter(Boolean);
  return (await pgAll(
    `${LOT_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY CASE WHEN l.expires = '' THEN 1 ELSE 0 END, l.expires, l.received_on`,
    opts.productId ? [opts.productId] : [],
  )).map(toLot);
}
export async function findLotByCode(code: string): Promise<Lot | null> {
  await ensureDb();
  const r = await pgOne(
    `${LOT_SELECT} WHERE lower(l.lot) = lower(?) ORDER BY (SELECT COALESCE(SUM(qty),0) FROM stock_moves m WHERE m.lot_id = l.id) DESC LIMIT 1`,
    [code.trim()],
  );
  return r ? toLot(r) : null;
}
export async function receiveLot(l: { productId: string; lot: string; expires: string; receivedOn: string; supplier: string; unitCost: number; qty: number; createdBy: string }): Promise<string> {
  await ensureDb();
  const id = uid();
  await pgTransaction(async () => {
    await pgRun(
      "INSERT INTO lots (id,product_id,lot,expires,received_on,supplier,unit_cost,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [id, l.productId, l.lot, l.expires, l.receivedOn, l.supplier, l.unitCost, l.createdBy, now()],
    );
    await addMove({ productId: l.productId, lotId: id, qty: l.qty, reason: "ingreso", createdBy: l.createdBy, date: l.receivedOn, note: l.supplier ? `Proveedor: ${l.supplier}` : "" });
    if (l.unitCost > 0) await pgRun("UPDATE products SET unit_cost = ? WHERE id = ?", [l.unitCost, l.productId]); // el último costo queda como referencia
  });
  return id;
}

/* Movimientos */
export type Move = { id: string; productId: string; lotId: string; qty: number; reason: string; patientId: string; formId: string; note: string; createdBy: string; createdAt: string; date: string };
export async function addMove(m: Omit<Move, "id" | "createdAt" | "patientId" | "formId" | "note"> & Partial<Pick<Move, "patientId" | "formId" | "note">>) {
  await ensureDb();
  await pgRun(
    "INSERT INTO stock_moves (id,product_id,lot_id,qty,reason,patient_id,form_id,note,created_by,created_at,date) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [uid(), m.productId, m.lotId, m.qty, m.reason, m.patientId || "", m.formId || "", m.note || "", m.createdBy, now(), m.date],
  );
}

/**
 * Descuenta del stock lo anotado en una ficha (filas con producto, cantidad y lote).
 * Solo descuenta las filas cuyo lote existe en el inventario. Devuelve cuántas descontó.
 */
export async function consumeFromForm(rows: { producto: string; cantidad: string; lote: string }[], ctx: { patientId: string; formId: string; createdBy: string; date: string }): Promise<number> {
  let n = 0;
  for (const r of rows) {
    if (!r.lote) continue;
    const lot = await findLotByCode(r.lote);
    const qty = parseQty(r.cantidad);
    if (!lot || !(qty > 0)) continue;
    await addMove({ productId: lot.productId, lotId: lot.id, qty: -qty, reason: "uso", patientId: ctx.patientId, formId: ctx.formId, createdBy: ctx.createdBy, date: ctx.date });
    n++;
  }
  return n;
}

/** Trazabilidad: en qué pacientes se usó un lote. */
export async function lotUsage(code: string): Promise<{ lot: Lot | null; uses: { date: string; qty: number; patientId: string; patientName: string; createdBy: string; formId: string }[] }> {
  const lot = await findLotByCode(code);
  if (!lot) return { lot: null, uses: [] };
  const rows = await pgAll(
    `SELECT m.*, p.first_name, p.last_name1, p.last_name2 FROM stock_moves m JOIN lots l ON l.id = m.lot_id
     LEFT JOIN patients p ON p.id = m.patient_id WHERE lower(l.lot) = lower(?) AND m.reason = 'uso' ORDER BY m.date DESC`,
    [code.trim()],
  );
  return {
    lot,
    uses: rows.map(r => ({
      date: S(r.date), qty: -Number(r.qty), patientId: S(r.patient_id), createdBy: S(r.created_by), formId: S(r.form_id),
      patientName: [S(r.first_name), S(r.last_name1), S(r.last_name2)].filter(Boolean).join(" ") || "—",
    })),
  };
}

/* Recetas de insumos */
export type RecipeItem = { productId: string; qty: number };
export async function recipeOf(treatmentId: string): Promise<RecipeItem[]> {
  await ensureDb();
  return (await pgAll("SELECT product_id, qty FROM recipes WHERE treatment_id = ?", [treatmentId])).map(r => ({ productId: S(r.product_id), qty: Number(r.qty) }));
}
export async function allRecipes(): Promise<Record<string, RecipeItem[]>> {
  await ensureDb();
  const out: Record<string, RecipeItem[]> = {};
  for (const r of await pgAll("SELECT * FROM recipes")) (out[S(r.treatment_id)] ||= []).push({ productId: S(r.product_id), qty: Number(r.qty) });
  return out;
}
export async function saveRecipe(treatmentId: string, items: RecipeItem[]) {
  await ensureDb();
  await pgTransaction(async () => {
    await pgRun("DELETE FROM recipes WHERE treatment_id = ?", [treatmentId]);
    for (const i of items) {
      if (i.qty > 0) {
        await pgRun("INSERT INTO recipes (treatment_id, product_id, qty) VALUES (?,?,?) ON CONFLICT (treatment_id, product_id) DO UPDATE SET qty = excluded.qty", [treatmentId, i.productId, i.qty]);
      }
    }
  });
}
/** Costo de insumos de un tratamiento según su receta (al costo actual de cada producto). */
export function recipeCost(items: RecipeItem[], products: Product[]): number {
  return Math.round(items.reduce((s, i) => s + i.qty * (products.find(p => p.id === i.productId)?.unitCost || 0), 0));
}

/* Costo real de lo usado en un período (al costo de cada lote; si el lote no tiene costo, el del producto). */
export async function usageCostBetween(from: string, to: string): Promise<{ total: number; byProduct: { name: string; qty: number; unit: string; cost: number }[] }> {
  await ensureDb();
  const rows = await pgAll(
    `SELECT p.name, p.unit, SUM(-m.qty) AS qty, SUM(-m.qty * CASE WHEN l.unit_cost > 0 THEN l.unit_cost ELSE p.unit_cost END) AS cost
     FROM stock_moves m JOIN products p ON p.id = m.product_id LEFT JOIN lots l ON l.id = m.lot_id
     WHERE m.reason IN ('uso','vencido','ajuste') AND m.qty < 0 AND m.date >= ? AND m.date <= ? GROUP BY p.id, p.name, p.unit ORDER BY cost DESC`,
    [from, to],
  );
  const byProduct = rows.map(r => ({ name: S(r.name), unit: S(r.unit), qty: Math.round(Number(r.qty) * 100) / 100, cost: Math.round(Number(r.cost)) }));
  return { total: byProduct.reduce((s, x) => s + x.cost, 0), byProduct };
}

/** Avisos: productos bajo el mínimo y lotes con stock que vencen en 60 días. */
export async function inventoryAlerts(): Promise<{ low: Product[]; expiring: Lot[] }> {
  const limit = addDays(todayCL(), 60);
  const [products, lots] = await Promise.all([listProducts(), listLots({ withStock: true })]);
  return {
    low: products.filter(p => p.active && p.minStock > 0 && p.stock <= p.minStock),
    expiring: lots.filter(l => l.expires && l.expires <= limit),
  };
}
