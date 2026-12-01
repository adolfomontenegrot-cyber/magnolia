import Link from "next/link";
import { notFound } from "next/navigation";
import { NewFormPicker } from "@/components/ClinicalForms";
import { requireStaff } from "@/lib/auth";
import { listLots } from "@/lib/inventory";
import { formTemplates } from "@/lib/templates-store";
import { bookingsOfPatient, fullName, getPatient } from "@/lib/records";

export default async function NuevaFicha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string; cita?: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const { tipo, cita } = await searchParams;
  const [p, templates, allLots, allBookings] = await Promise.all([
    getPatient(id),
    formTemplates(),
    listLots({ withStock: true }),
    bookingsOfPatient(id),
  ]);
  if (!p) notFound();
  return (
    <>
      <p className="crumbs"><Link href="/panel/pacientes">Pacientes</Link> / <Link href={`/panel/pacientes/${p.id}?tab=fichas`}>{fullName(p)}</Link> / Nueva ficha</p>
      {user.kind !== "pro" ? (
        <p className="mock-banner">Las fichas clínicas las hace un profesional que entra con su propia clave.</p>
      ) : (
        <div className="panel-box" style={{ maxWidth: 920 }}>
          <div style={{ marginBottom: 14 }}>
            <h1 style={{ margin: "0 0 2px", fontSize: 28 }}>Nueva ficha clínica</h1>
            <p className="muted" style={{ margin: 0 }}>{fullName(p)}{p.rut && ` · ${p.rut}`}</p>
          </div>
          <NewFormPicker
            patientId={p.id}
            templates={templates}
            defaultType={tipo || ""}
            defaultBooking={cita}
            lots={allLots.map(l => ({ lot: l.lot, product: l.productName, unit: l.unit, stock: l.stock, expires: l.expires }))}
            bookings={allBookings.filter(b => b.status === "confirmada" || b.status === "atendida").slice(0, 15)
              .map(b => ({ id: b.id, label: `${b.date.split("-").reverse().join("-")} ${b.start} · ${b.treatmentName}` }))}
          />
        </div>
      )}
    </>
  );
}
