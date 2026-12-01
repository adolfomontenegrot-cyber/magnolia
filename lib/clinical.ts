import "server-only";
import { formsOfPatient, type ClinicalForm } from "./records";
import { formTemplate } from "./templates-store";

export async function clinicalAlerts(forms: ClinicalForm[]): Promise<{ label: string; detail: string; date: string }[]> {
  const out: { label: string; detail: string; date: string }[] = [];
  const seen = new Set<string>();
  const types = [...new Set(forms.map(f => f.type))];
  for (const type of types) {
    const latest = forms.find(f => f.type === type)!;
    const t = latest.template || await formTemplate(type);
    if (!t) continue;
    for (const f of t.sections.flatMap(s => s.fields)) {
      if (f.type !== "yesno" || !f.alert || latest.data[f.key] !== "si" || seen.has(f.alert)) continue;
      seen.add(f.alert);
      out.push({ label: f.alert, detail: String(latest.data[`${f.key}__detalle`] || ""), date: latest.createdAt.slice(0, 10) });
    }
  }
  return out;
}

export async function alertsForPatient(patientId: string) {
  return clinicalAlerts(await formsOfPatient(patientId));
}
