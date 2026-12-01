import { NextResponse } from "next/server";
import { syncCalendars } from "@/lib/sync";

// Revisa Google Calendar (ausencias, arriendos anotados a mano) y pide reemplazos si hace falta.
// La web también lo hace sola cada vez que alguien mira horarios; esto asegura que corra aunque nadie entre.
// Llamar cada 10 minutos desde el programador de tareas del hosting:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://TU-DOMINIO/api/cron/sync
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  await syncCalendars(true);
  return NextResponse.json({ ok: true });
}
