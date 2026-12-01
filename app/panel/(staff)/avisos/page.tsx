import { requireAdmin } from "@/lib/auth";
import { BroadcastForm, RemindersButton } from "@/components/PanelNotices";
import { listPushSubscriptions } from "@/lib/db";
import { pushReady } from "@/lib/push";

export default async function AvisosPage() {
  await requireAdmin();
  const all = await listPushSubscriptions();
  const promos = all.filter(s => s.promos).length;
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Avisos a la app</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "70ch" }}>
        Notificaciones que llegan al celular de tus pacientes, aunque no tengan la página abierta. Solo reciben avisos quienes los aceptaron.
      </p>
      {!pushReady() && <div className="mock-banner">Faltan las claves de notificaciones en .env.local.</div>}
      <div className="stats" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <div><span>Teléfonos con notificaciones</span><strong>{all.length}</strong></div>
        <div><span>Aceptan novedades</span><strong>{promos}</strong></div>
      </div>
      <div className="agenda">
        <section className="panel-box">
          <h2>Enviar novedad o promoción</h2>
          <BroadcastForm />
        </section>
        <section className="panel-box">
          <h2>Recordatorios de hora</h2>
          <p className="muted" style={{ fontSize: 14, marginTop: -6 }}>
            Se envían solos todos los días a quienes tienen hora mañana, cuando la web esté publicada. Aquí puedes mandarlos ahora a mano. Nadie recibe el mismo recordatorio dos veces.
          </p>
          <RemindersButton />
        </section>
      </div>
    </>
  );
}
