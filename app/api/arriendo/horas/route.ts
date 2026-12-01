import { NextResponse } from "next/server";
import { rentalStarts } from "@/lib/rental";
import { syncCalendars } from "@/lib/sync";
import { isValidDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get("d") || "";
  if (!isValidDate(d)) return NextResponse.json({ starts: [] }, { status: 400 });
  await syncCalendars();
  return NextResponse.json({ starts: await rentalStarts(d) }, { headers: { "Cache-Control": "no-store" } });
}
