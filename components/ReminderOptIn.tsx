"use client";
import { useState } from "react";
import { subscribePush, type SubscribeResult } from "@/lib/pwa-client";

const MESSAGES: Record<SubscribeResult, string> = {
  ok: "Listo. Te avisaremos el día antes de tu hora.",
  denied: "No diste permiso para notificaciones. Puedes activarlas en la configuración del navegador.",
  unsupported: "Este navegador no permite notificaciones. Prueba con Chrome o instala la app.",
  "needs-install": "En iPhone primero instala la app: toca Compartir y luego “Agregar a inicio”. Después abre la app y activa el recordatorio.",
  error: "No pudimos activar el recordatorio. Intenta de nuevo.",
};

/** Botón para recibir el recordatorio de una reserva (y, si quiere, novedades). */
export default function ReminderOptIn({ bookingId }: { bookingId: string }) {
  const [promos, setPromos] = useState(false);
  const [state, setState] = useState<SubscribeResult | "idle" | "busy">("idle");
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return null;

  return (
    <div className="panel-box" style={{ marginTop: 16, textAlign: "left", display: "grid", gap: 10 }}>
      <b>¿Te recordamos tu hora?</b>
      <span className="muted" style={{ fontSize: 14 }}>Te llega una notificación al celular el día antes.</span>
      {state !== "ok" && (
        <>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={promos} onChange={e => setPromos(e.target.checked)} />
            También quiero recibir novedades y promociones de Magnolia Derm
          </label>
          <button className="btn btn-primary" disabled={state === "busy"}
            onClick={async () => { setState("busy"); setState(await subscribePush({ bookingId, promos })); }}>
            {state === "busy" ? "Activando…" : "Activar recordatorio"}
          </button>
        </>
      )}
      {state !== "idle" && state !== "busy" && <p className={`msg ${state === "ok" ? "ok" : "err"}`} role="status">{MESSAGES[state]}</p>}
    </div>
  );
}
