"use server";
import { revalidatePath } from "next/cache";
import { syncBookingEvent } from "@/lib/agenda";
import { answerShiftRequest, getBooking, getShiftRequest, updateBooking } from "@/lib/db";

export async function respondShiftRequestAction(token: string, decision: "aprobada" | "rechazada") {
  const req = await getShiftRequest(token);
  if (!req || req.status !== "pendiente") return;
  const changed = await answerShiftRequest(token, decision);
  if (!changed) return;
  const b = await getBooking(req.bookingId);
  if (b) {
    if (decision === "aprobada") {
      await updateBooking(b.id, { status: "confirmada" });
      await syncBookingEvent(b.id);
    } else {
      await updateBooking(b.id, { status: "cancelada" });
      await syncBookingEvent(b.id);
    }
  }
  revalidatePath(`/permiso/${token}`);
  revalidatePath("/panel");
}
