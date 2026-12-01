"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { getTreatment } from "@/lib/db";
import { addMove, getProduct, listLots, receiveLot, saveProduct, saveRecipe, UNITS } from "@/lib/inventory";
import { isValidDate, todayCL } from "@/lib/time";

type Result = { error?: string; ok?: string };
const str = (fd: FormData, k: string, max = 120) => String(fd.get(k) || "").trim().slice(0, max);
const num = (fd: FormData, k: string) => Number(String(fd.get(k) || "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0;
const done = () => { revalidatePath("/panel/inventario"); revalidatePath("/panel/ventas"); };

export async function saveProductAction(id: string, _: unknown, fd: FormData): Promise<Result> {
  await requireAdmin();
  const name = str(fd, "name");
  const unit = str(fd, "unit", 20);
  if (!name) return { error: "Escribe el nombre del producto." };
  if (!UNITS.includes(unit)) return { error: "Elige la unidad." };
  if (id && !(await getProduct(id))) return { error: "No encontramos ese producto." };
  await saveProduct({ id: id || undefined, name, brand: str(fd, "brand"), unit, unitCost: Math.max(0, Math.round(num(fd, "unitCost"))), minStock: Math.max(0, num(fd, "minStock")), active: id ? fd.get("active") === "on" : true });
  done();
  return { ok: id ? "Guardado." : `${name} agregado. Ahora ingresa su primer lote.` };
}

export async function receiveLotAction(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireAdmin();
  const p = await getProduct(str(fd, "productId", 60));
  if (!p) return { error: "Elige el producto." };
  const lot = str(fd, "lot", 60), qty = num(fd, "qty");
  const expires = str(fd, "expires", 10), receivedOn = str(fd, "receivedOn", 10) || todayCL();
  if (!lot) return { error: "Escribe el número de lote (viene en la caja)." };
  if (!(qty > 0)) return { error: "Escribe la cantidad que llegó." };
  if (expires && !isValidDate(expires)) return { error: "Revisa la fecha de vencimiento." };
  if (!isValidDate(receivedOn)) return { error: "Revisa la fecha de ingreso." };
  await receiveLot({ productId: p.id, lot, expires, receivedOn, supplier: str(fd, "supplier"), unitCost: Math.max(0, Math.round(num(fd, "unitCost"))), qty, createdBy: user.name });
  done();
  return { ok: `Ingresado: ${qty} ${p.unit} de ${p.name}, lote ${lot}.` };
}

export async function moveAction(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireAdmin();
  const lot = (await listLots()).find(l => l.id === str(fd, "lotId", 60));
  if (!lot) return { error: "Elige el lote." };
  const reason = str(fd, "reason", 20);
  const qty = num(fd, "qty");
  if (!["uso", "vencido", "ajuste"].includes(reason)) return { error: "Elige el motivo." };
  if (!qty) return { error: "Escribe la cantidad." };
  const signed = reason === "ajuste" ? qty : -Math.abs(qty);
  if (lot.stock + signed < 0) return { error: `Ese lote tiene ${lot.stock} ${lot.unit}.` };
  await addMove({ productId: lot.productId, lotId: lot.id, qty: signed, reason, createdBy: user.name, date: todayCL(), note: str(fd, "note", 200) });
  done();
  return { ok: "Movimiento anotado." };
}

export async function saveRecipeAction(treatmentId: string, _: unknown, fd: FormData): Promise<Result> {
  await requireAdmin();
  if (!(await getTreatment(treatmentId))) return { error: "No encontramos el tratamiento." };
  const raw = fd.getAll("productId").map((pid, i) => ({ productId: String(pid), qty: Number(String(fd.getAll("qty")[i] || "").replace(",", ".")) || 0 }))
    .filter(i => i.productId && i.qty > 0);
  const items = [];
  for (const i of raw) if (await getProduct(i.productId)) items.push(i);
  await saveRecipe(treatmentId, items);
  done();
  return { ok: "Receta guardada." };
}
