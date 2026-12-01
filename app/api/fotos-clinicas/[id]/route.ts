import fs from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth";
import { uploadsDir } from "@/lib/db";
import { currentPatientId } from "@/lib/patient-auth";
import { getPhoto } from "@/lib/records";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

// Fotos clínicas: para profesionales con su clave o para el propio paciente autenticado en /mi-ficha. Nunca en caché.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [user, patientId] = await Promise.all([currentUser(), currentPatientId()]);
  const { id } = await params;
  const p = await getPhoto(id);
  if (!p || !/^[a-f0-9-]+\.(jpg|png|webp)$/.test(p.file)) return new Response("No encontrada", { status: 404 });
  if (user?.kind !== "pro" && (!patientId || patientId !== p.patientId)) return new Response("No autorizado", { status: 401 });
  try {
    const data = await fs.readFile(path.join(uploadsDir(), "clinico", p.file));
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": TYPES[p.file.split(".").pop()!], "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response("No encontrada", { status: 404 });
  }
}
