import "server-only";
import { CONSENT_TEMPLATES, FORM_TEMPLATES, INDICATIONS, type ConsentTemplate, type FormTemplate } from "./clinical-templates";
import { ensureDb } from "./db";
import { pgAll, pgOne, pgRun } from "./pg";

// Plantillas editables desde el panel. Las de fábrica (lib/clinical-templates.ts) son la base;
// lo que se cambia en el panel queda guardado aquí con el mismo id y reemplaza a la original.

type Kind = "form" | "consent" | "indication";
type Row = { id: string; data: string; hidden: number };
async function rows(kind: Kind): Promise<Row[]> {
  await ensureDb();
  return pgAll<Row>("SELECT id, data, hidden FROM custom_templates WHERE kind = ?", [kind]);
}

async function merge<T extends { id: string }>(base: T[], kind: Kind, includeHidden: boolean): Promise<(T & { custom: boolean; builtIn: boolean; hidden: boolean })[]> {
  const over = new Map((await rows(kind)).map(r => [r.id, r]));
  const out = base.map(b => {
    const o = over.get(b.id);
    return { ...(o ? (JSON.parse(o.data) as T) : b), id: b.id, custom: !!o, builtIn: true, hidden: !!o?.hidden };
  });
  for (const r of over.values()) if (!base.some(b => b.id === r.id)) out.push({ ...(JSON.parse(r.data) as T), id: r.id, custom: true, builtIn: false, hidden: !!r.hidden });
  return includeHidden ? out : out.filter(x => !x.hidden);
}

/* Indicaciones (textos listos para la receta) */
export async function indications(): Promise<Record<string, string>> {
  const base = Object.entries(INDICATIONS).map(([name, text]) => ({ id: name, name, text }));
  return Object.fromEntries((await merge(base, "indication", false)).map(x => [x.name, x.text]));
}
export async function indicationList() {
  return merge(Object.entries(INDICATIONS).map(([name, text]) => ({ id: name, name, text })), "indication", true);
}

/* Fichas */
export async function formTemplates(includeHidden = false) {
  const ind = await indications();
  // La plantilla de receta siempre muestra las indicaciones vigentes como textos listos.
  return (await merge(FORM_TEMPLATES, "form", includeHidden)).map(t => t.id !== "receta" ? t : {
    ...t, sections: t.sections.map(s => ({ ...s, fields: s.fields.map(f => f.type === "textarea" && f.key === "texto" ? { ...f, presets: ind } : f) })),
  });
}
export async function formTemplate(id: string): Promise<FormTemplate | undefined> {
  return (await formTemplates(true)).find(t => t.id === id);
}

/* Consentimientos */
export const consentTemplates = (includeHidden = false) => merge(CONSENT_TEMPLATES, "consent", includeHidden);
export async function consentTemplate(id: string): Promise<ConsentTemplate | undefined> {
  return (await consentTemplates(true)).find(t => t.id === id);
}

/* Guardar */
export async function saveTemplate(kind: Kind, id: string, data: object, by: string) {
  await ensureDb();
  await pgRun(
    `INSERT INTO custom_templates (kind, id, data, hidden, updated_by, updated_at) VALUES (?,?,?,0,?,?)
     ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, hidden = 0, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [kind, id, JSON.stringify(data), by, new Date().toISOString()],
  );
}
/** Oculta una plantilla (las fichas ya hechas con ella se siguen viendo). */
export async function hideTemplate(kind: Kind, id: string, by: string, hidden: boolean) {
  await ensureDb();
  const cur = await pgOne("SELECT 1 FROM custom_templates WHERE kind = ? AND id = ?", [kind, id]);
  if (cur) {
    await pgRun("UPDATE custom_templates SET hidden = ?, updated_by = ?, updated_at = ? WHERE kind = ? AND id = ?", [hidden ? 1 : 0, by, new Date().toISOString(), kind, id]);
  } else {
    const base = kind === "form" ? FORM_TEMPLATES.find(t => t.id === id) : kind === "consent" ? CONSENT_TEMPLATES.find(t => t.id === id)
      : INDICATIONS[id] !== undefined ? { id, name: id, text: INDICATIONS[id] } : null;
    if (base) {
      await pgRun("INSERT INTO custom_templates (kind, id, data, hidden, updated_by, updated_at) VALUES (?,?,?,?,?,?)", [kind, id, JSON.stringify(base), hidden ? 1 : 0, by, new Date().toISOString()]);
    }
  }
}
/** Vuelve una plantilla de fábrica a su versión original. */
export async function restoreTemplate(kind: Kind, id: string) {
  await ensureDb();
  await pgRun("DELETE FROM custom_templates WHERE kind = ? AND id = ?", [kind, id]);
}
