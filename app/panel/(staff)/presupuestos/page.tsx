import { requireStaff } from "@/lib/auth";
import Link from "next/link";
import { QuoteBuilder, QuoteRowActions } from "@/components/PanelRecords";
import { listTreatments } from "@/lib/db";
import { fullName, getPatient, linkPendingBookings, listQuotes, patientOptions, quoteExpires, type QuoteStatus } from "@/lib/records";
import { clp, todayCL } from "@/lib/time";

const TABS: { key: string; label: string; statuses: QuoteStatus[] }[] = [
  { key: "enviados", label: "Enviados", statuses: ["borrador", "enviado"] },
  { key: "aceptados", label: "Aceptados", statuses: ["aceptado"] },
  { key: "no-aceptados", label: "No aceptados", statuses: ["rechazado"] },
];
const fmt = (d: string) => d.split("-").reverse().join("-");
const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 864e5);

export default async function PresupuestosPage({ searchParams }: { searchParams: Promise<{ v?: string; paciente?: string }> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  // Cada profesional ve los presupuestos que hizo; recepción, todos.
  const mine = <T extends { createdBy: string }>(xs: T[]) => user.kind === "pro" ? xs.filter(q => q.createdBy === user.name) : xs;
  await linkPendingBookings();
  const today = todayCL();
  const [rawQ, pre, opts, allTreatments] = await Promise.all([
    listQuotes(),
    sp.paciente ? getPatient(sp.paciente) : Promise.resolve(null),
    patientOptions(),
    listTreatments(),
  ]);
  const allQ = mine(rawQ);
  const counts = { borrador: 0, enviado: 0, aceptado: 0, rechazado: 0 } as Record<QuoteStatus, number>;
  for (const q of allQ) counts[q.status]++;
  const tab = TABS.find(t => t.key === sp.v);
  const quotePatients = await Promise.all(
    opts.map(async o => ({ ...o, name: fullName((await getPatient(o.id))!) })),
  );
  const emailMap = Object.fromEntries(
    await Promise.all([...new Set(allQ.map(q => q.patientId))].map(async pid => [pid, !!(await getPatient(pid))?.email] as const)),
  );
  return (
    <>
      <h1 style={{ marginBottom: 14 }}>Presupuestos</h1>
      <nav className="tabs" aria-label="Ver">
        <Link className="chip" href="/panel/presupuestos" aria-pressed={!tab}>Crear presupuesto</Link>
        {TABS.map(t => <Link key={t.key} className="chip" href={`?v=${t.key}`} aria-pressed={tab?.key === t.key}>{t.label} ({t.statuses.reduce((s, x) => s + counts[x], 0)})</Link>)}
      </nav>
      {!tab ? (
        <QuoteBuilder today={today} defaultPatientId={pre?.id}
          patients={quotePatients}
          treatments={allTreatments.map(t => ({ id: t.id, name: t.name, price: t.price }))}
          clinicLogo={<>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={135} height={41} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={135} height={41} />
          </>} />
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>N°</th><th>Fecha</th><th>Paciente</th><th>Presupuesto</th><th style={{ textAlign: "right" }}>Total</th><th>Vence en</th><th>Enviado por</th><th></th></tr></thead>
            <tbody>
              {allQ.filter(q => tab.statuses.includes(q.status)).map(q => {
                const left = daysBetween(today, quoteExpires(q));
                return (
                  <tr key={q.id}>
                    <td>{q.number}</td>
                    <td>{fmt(q.date)}</td>
                    <td className="name"><Link href={`/panel/pacientes/${q.patientId}`}>{q.patientName}</Link></td>
                    <td><a href={`/presupuesto/${q.token}`} target="_blank">Ver</a></td>
                    <td style={{ textAlign: "right" }}>{clp(q.total)}</td>
                    <td style={{ color: left <= 3 ? "var(--danger)" : undefined }}>{q.status === "aceptado" || q.status === "rechazado" ? "—" : left < 0 ? "Vencido" : `${left} días`}</td>
                    <td className="sub">{q.sentAt ? `${q.sentBy} · ${fmt(q.sentAt.slice(0, 10))}` : `Guardado por ${q.createdBy}`}</td>
                    <td><QuoteRowActions id={q.id} status={q.status} hasEmail={!!emailMap[q.patientId]} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
