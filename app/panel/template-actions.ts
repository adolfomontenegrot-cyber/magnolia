"use server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireClinician } from "@/lib/auth";
import type { Field, FormTemplate } from "@/lib/clinical-templates";
import { hideTemplate, restoreTemplate, saveTemplate } from "@/lib/templates-store";

type Result = { error?: string; ok?: string };
const TYPES = ["text", "textarea", "date", "number", "yesno", "select", "zones", "products", "signature"];
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "campo";

async function who(): Promise<string | { name: string }> {
  try { return await requireClinician(); } catch (e) { return (e as Error).message; }
}

/** Valida y limpia una plantilla de ficha que viene del editor. */
function cleanForm(raw: unknown, id: string): FormTemplate | string {
  const t = raw as FormTemplate;
  const name = String(t?.name || "").trim().slice(0, 80);
  if (!name) return "Ponle nombre a la ficha.";
  const used = new Set<string>();
  const sections = (Array.isArray(t.sections) ? t.sections : []).slice(0, 20).map(s => ({
    title: String(s.title || "").trim().slice(0, 80) || "Sección",
    fields: (Array.isArray(s.fields) ? s.fields : []).slice(0, 80).flatMap((f): Field[] => {
      const label = String(f.label || "").trim().slice(0, 200);
      if (!label || !TYPES.includes(f.type)) return [];
      let key = /^[a-z0-9-]{1,40}$/.test(String(f.key || "")) ? String(f.key) : slug(label);
      while (used.has(key)) key = `${key}-${crypto.randomBytes(2).toString("hex")}`;
      used.add(key);
      if (f.type === "yesno") return [{ key, label, type: "yesno", detail: String(f.detail || "").slice(0, 80) || undefined, alert: String(f.alert || "").trim().slice(0, 120) || undefined }];
      if (f.type === "select") {
        const options = (Array.isArray(f.options) ? f.options : []).map(o => String(o).trim().slice(0, 80)).filter(Boolean).slice(0, 30);
        return options.length ? [{ key, label, type: "select", options }] : [];
      }
      if (f.type === "signature") return [{ key, label, type: "signature", who: f.who === "profesional" ? "profesional" : "paciente", declaration: String(f.declaration || "").trim().slice(0, 600) || undefined }];
      if (f.type === "zones" || f.type === "products") return [{ key, label, type: f.type }];
      return [{ key, label, type: f.type as "text" | "textarea" | "date" | "number" }];
    }),
  })).filter(s => s.fields.length);
  if (!sections.length) return "La ficha necesita al menos un campo.";
  return { id, name, description: String(t.description || "").trim().slice(0, 200), sections };
}

export async function saveFormTemplateAction(id: string, _: unknown, fd: FormData): Promise<Result & { id?: string }> {
  const u = await who();
  if (typeof u === "string") return { error: u };
  const finalId = id || `p-${slug(String(fd.get("name") || "ficha"))}-${crypto.randomBytes(2).toString("hex")}`;
  let raw: unknown;
  try { raw = JSON.parse(String(fd.get("template") || "{}")); } catch { return { error: "No se pudo leer la plantilla." }; }
  const t = cleanForm(raw, finalId);
  if (typeof t === "string") return { error: t };
  await saveTemplate("form", finalId, t, u.name);
  revalidatePath("/panel/plantillas");
  return { ok: "Plantilla guardada. Las fichas nuevas ya la usan; las anteriores se siguen viendo como se guardaron.", id: finalId };
}

export async function saveConsentTemplateAction(id: string, _: unknown, fd: FormData): Promise<Result> {
  const u = await who();
  if (typeof u === "string") return { error: u };
  const name = String(fd.get("name") || "").trim().slice(0, 100), body = String(fd.get("body") || "").trim().slice(0, 20000);
  if (!name || body.length < 30) return { error: "Escribe el nombre y el texto del consentimiento." };
  const finalId = id || `p-${slug(name)}-${crypto.randomBytes(2).toString("hex")}`;
  await saveTemplate("consent", finalId, { id: finalId, name, body }, u.name);
  revalidatePath("/panel/plantillas");
  return { ok: "Consentimiento guardado. Los ya firmados conservan el texto que firmaron." };
}

export async function saveIndicationAction(id: string, _: unknown, fd: FormData): Promise<Result> {
  const u = await who();
  if (typeof u === "string") return { error: u };
  const name = String(fd.get("name") || "").trim().slice(0, 60), text = String(fd.get("text") || "").trim().slice(0, 6000);
  if (!name || !text) return { error: "Escribe el nombre y el texto." };
  const finalId = id || name;
  await saveTemplate("indication", finalId, { id: finalId, name, text }, u.name);
  revalidatePath("/panel/plantillas");
  return { ok: "Indicaciones guardadas." };
}

export async function hideTemplateAction(kind: "form" | "consent" | "indication", id: string, hidden: boolean) {
  const u = await who();
  if (typeof u === "string") return;
  await hideTemplate(kind, id, u.name, hidden);
  revalidatePath("/panel/plantillas");
}

export async function restoreTemplateAction(kind: "form" | "consent" | "indication", id: string) {
  const u = await who();
  if (typeof u === "string") return;
  await restoreTemplate(kind, id);
  revalidatePath("/panel/plantillas");
}
