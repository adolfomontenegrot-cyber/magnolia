import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { PlanForm, PlanSessionControls } from "@/components/PanelRecords";
import { listProfessionals, listTreatments } from "@/lib/db";
import { linkPendingBookings, listPlans, patientOptions, planActive } from "@/lib/records";
import { clp, todayCL } from "@/lib/time";

const fmt = (d: string) => d.split("-").reverse().join("-");

export default async function PlanesPage({ searchParams }: { searchParams: Promise<{ v?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  await linkPendingBookings();
  const today = todayCL();
  const inactive = sp.v === "inactivos";
  const q = (sp.q || "").trim().toLowerCase();
  const [all, allPros, ptOpts, allTreatments] = await Promise.all([listPlans(), listProfessionals(), patientOptions(), listTreatments()]);
  const list = all.filter(p => planActive(p, today) !== inactive).filter(p => !q || `${p.patientName} ${p.name}`.toLowerCase().includes(q));
  const pros = allPros.map(p => ({ id: p.id, name: p.name }));
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Planes de sesiones</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "70ch" }}>Packs de varias sesiones (por ejemplo 3 peelings). Se venden una vez y se va descontando cada sesión hasta completarlas o hasta la fecha de término.</p>
      <nav className="tabs" aria-label="Ver">
        <Link className="chip" href="/panel/planes" aria-pressed={!inactive}>Activos ({all.filter(p => planActive(p, today)).length})</Link>
        <Link className="chip" href="?v=inactivos" aria-pressed={inactive}>Terminados ({all.filter(p => !planActive(p, today)).length})</Link>
      </nav>
      <form method="get" style={{ marginBottom: 12 }}>
        {inactive && <input type="hidden" name="v" value="inactivos" />}
        <input className="input" name="q" defaultValue={sp.q} placeholder="Buscar por paciente o plan…" aria-label="Buscar" />
      </form>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Paciente</th><th>Plan</th><th>Inicio</th><th>Término</th><th>Sesiones</th><th style={{ textAlign: "right" }}>Valor</th><th>Creado por</th><th></th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: "center", padding: 24 }}>No hay planes {inactive ? "terminados" : "activos"}.</td></tr>}
            {list.map(p => (
              <tr key={p.id}>
                <td className="name"><Link href={`/panel/pacientes/${p.patientId}`}>{p.patientName}</Link></td>
                <td>{p.name}</td>
                <td>{fmt(p.startDate)}</td>
                <td>{fmt(p.endDate)}</td>
                <td>{p.used}/{p.sessions} usadas</td>
                <td style={{ textAlign: "right" }}>{clp(p.price)}</td>
                <td className="sub">{p.createdBy}</td>
                <td><PlanSessionControls planId={p.id} pros={pros} canUse={planActive(p, today)} canUndo={p.used > 0 && !p.closedAt} today={today} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="panel-box" style={{ marginTop: 24, maxWidth: 720 }}>
        <h2>Nuevo plan</h2>
        <PlanForm patients={ptOpts} treatments={allTreatments.map(t => ({ id: t.id, name: t.name, price: t.price }))} pros={pros} today={today} />
      </section>
    </>
  );
}
