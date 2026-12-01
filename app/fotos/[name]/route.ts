import fs from "node:fs/promises";
import path from "node:path";
import { uploadsDir } from "@/lib/db";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

// Sirve las fotos subidas desde el panel (guardadas en el disco permanente).
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(name)) return new Response("No encontrada", { status: 404 });
  try {
    const data = await fs.readFile(path.join(uploadsDir(), name));
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": TYPES[name.split(".").pop()!], "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("No encontrada", { status: 404 });
  }
}
