import { NextResponse } from "next/server";
import { sendControlReminders } from "@/lib/controls";
import { sendTomorrowReminders } from "@/lib/push";

// Llamar una vez al día (por ejemplo a las 18:00) desde el programador de tareas del hosting:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://TU-DOMINIO/api/cron/reminders
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  return NextResponse.json({ citas: await sendTomorrowReminders(), controles: await sendControlReminders() });
}
