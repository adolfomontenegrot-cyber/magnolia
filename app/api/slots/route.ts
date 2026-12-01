import { NextResponse } from "next/server";
import { getTreatment } from "@/lib/db";
import { ANY, freeSlots } from "@/lib/slots";
import { syncCalendars } from "@/lib/sync";
import { isValidDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const t = await getTreatment(url.searchParams.get("t") || "");
  const d = url.searchParams.get("d") || "";
  const p = url.searchParams.get("p") || ANY;
  if (!t || !t.active || !isValidDate(d)) return NextResponse.json({ slots: [] }, { status: 400 });
  await syncCalendars();
  return NextResponse.json({ slots: await freeSlots(d, t, p) }, { headers: { "Cache-Control": "no-store" } });
}
