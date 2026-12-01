import type { MetadataRoute } from "next";
import { baseUrl } from "@/lib/clinic";
import { listProfessionals, listTreatments } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const b = baseUrl();
  const [treatments, pros] = await Promise.all([listTreatments({ onlyActive: true }), listProfessionals({ onlyActive: true })]);
  return [
    { url: `${b}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${b}/reservar`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${b}/dra-berenguela`, changeFrequency: "monthly", priority: 0.8 },
    ...treatments.map(t => ({ url: `${b}/reservar/${t.id}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...pros.map(p => ({ url: `${b}/equipo/${p.id}`, changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: `${b}/privacidad`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
