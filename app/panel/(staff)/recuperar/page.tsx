import Link from "next/link";
import { ControlRemindersButton } from "@/components/PanelRecords";
import { requireAdmin } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/catalog";
import { missedBookingsForFollowUp } from "@/lib/db";
import { controlReminded, controlsDue, lapsedPatients, linkPendingBookings } from "@/lib/records";
import { addDays, todayCL } from "@/lib/time";

const fmt = (d: string) => d.split("-").reverse().join("-");
function wa(phone: string, text: string) {
  let d = phone.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  return d.length >= 10 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : "";
}

export default async function RecuperarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  await linkPendingBookings();
  const today = todayCL();
  const months = [3, 4, 6, 9, 12].includes(Number(sp.m)) ? Number(sp.m) : 4;
  const [missed, allControls, lapsed] = await Promise.all([
    missedBookingsForFollowUp(addDays(today, -60)),
    controlsDue(),
    lapsedPatients(months),
  ]);
  const controls = allControls.filter(c => !c.hasLaterBooking && c.date <= addDays(today, 14));
  const remindedMap = Object.fromEntries(
    await Promise.all(controls.map(async c => [c.formId, await controlReminded(c.formId)] as const)),
  );
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Pacientes por recuperar</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "70ch" }}>Seguimiento rápido de quienes no asistieron o cancelaron, controles pendientes y pacientes que no vuelven hace meses. Escríbeles por WhatsApp con un toque.</p>

      <section className="panel-box" style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
          <h2>No asistieron o cancelaron ({missed.length})</h2>
          <span className="muted" style={{ fontSize: 13 }}>Últimos 60 días · sin hora nueva agendada</span>
        </div>
        {missed.length === 0 && <p className="muted" style={{ margin: 0 }}>¡Súper! No hay pacientes pendientes de seguimiento por inasistencia o cancelación.</p>}
        <div className="rows">
          {missed.map(b => {
            const first = b.name.split(" ")[0] || b.name;
            const msg = b.status === "no_asiste"
              ? `Hola ${first}, te escribimos de Magnolia Derm. Notamos que no pudiste venir a tu hora de ${b.treatmentName} el ${fmt(b.date)}. ¿Te ayudamos a reagendarla?`
              : `Hola ${first}, te escribimos de Magnolia Derm por tu hora de ${b.treatmentName} del ${fmt(b.date)} que quedó cancelada. ¿Quieres que te busquemos un nuevo horario?`;
            const link = b.phone ? wa(b.phone, msg) : "";
            return (
              <div key={b.id}>
                <span>
                  {b.patientId ? <Link href={`/panel/pacientes/${b.patientId}`}><b>{b.name}</b></Link> : <b>{b.name}</b>}
                  <span className="sub" style={{ display: "block" }}>
                    {fmt(b.date)} {b.start} · {b.treatmentName}{b.professionalName ? ` · ${b.professionalName}` : ""}
                  </span>
                </span>
                <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span className={`pill ${b.status}`}>{STATUS_LABEL[b.status] || b.status}</span>
                  {link && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noopener">WhatsApp</a>}
                  <Link className="btn btn-ghost btn-sm" href={b.patientId ? `/panel?paciente=${b.patientId}#agregar` : "/panel"}>Reagendar</Link>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-box" style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
          <h2>Controles sin hora ({controls.length})</h2>
          <ControlRemindersButton />
        </div>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Sale de la fecha de “próximo control” de los planes y registros de evolución. Tres días antes se avisa solo por la app y por correo.</p>
        {controls.length === 0 && <p className="muted" style={{ margin: 0 }}>No hay controles pendientes.</p>}
        <div className="rows">
          {controls.map(c => {
            const late = c.date < today;
            const link = wa(c.phone, `Hola ${c.patientName.split(" ")[0]}, te escribimos de Magnolia Derm: ${late ? "quedó pendiente tu control" : `tu control es el ${fmt(c.date)}`}. ¿Te agendamos una hora?`);
            return (
              <div key={c.formId}>
                <span><Link href={`/panel/pacientes/${c.patientId}`}><b>{c.patientName}</b></Link>
                  <span className="sub" style={{ display: "block" }}>Control {fmt(c.date)} · {c.professionalName}{remindedMap[c.formId] ? " · ya se le avisó" : ""}</span></span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className={`pill ${late ? "cancelada" : "pendiente_pago"}`}>{late ? "Vencido" : "Próximo"}</span>
                  {link && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noopener">WhatsApp</a>}
                  <Link className="btn btn-ghost btn-sm" href={`/panel?paciente=${c.patientId}#agregar`}>Agendar</Link>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-box">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
          <h2>No vuelven hace más de {months} meses ({lapsed.length})</h2>
          <form method="get"><select className="select" name="m" defaultValue={months} style={{ width: "auto" }} aria-label="Meses">{[3, 4, 6, 9, 12].map(m => <option key={m} value={m}>{m} meses</option>)}</select> <button className="btn btn-ghost btn-sm">Ver</button></form>
        </div>
        {lapsed.length === 0 && <p className="muted" style={{ margin: 0 }}>Nadie en esta lista.</p>}
        <div className="rows">
          {lapsed.map(x => {
            const link = wa(x.phone, `Hola ${x.patientName.split(" ")[0]}, ¿cómo estás? Te escribimos de Magnolia Derm. Ya pasó un tiempo desde tu ${x.lastTreatment.toLowerCase()}; si quieres, te agendamos una evaluación de control.`);
            return (
              <div key={x.patientId}>
                <span><Link href={`/panel/pacientes/${x.patientId}`}><b>{x.patientName}</b></Link>
                  <span className="sub" style={{ display: "block" }}>Última vez {fmt(x.lastDate)} · {x.lastTreatment}</span></span>
                <span style={{ display: "flex", gap: 8 }}>
                  {link && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noopener">WhatsApp</a>}
                  <Link className="btn btn-ghost btn-sm" href={`/panel?paciente=${x.patientId}#agregar`}>Agendar</Link>
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
