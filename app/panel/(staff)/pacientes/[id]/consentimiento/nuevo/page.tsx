import Link from "next/link";
import { notFound } from "next/navigation";
import { ConsentForm } from "@/components/ClinicalForms";
import { requireStaff } from "@/lib/auth";
import { consentTemplates } from "@/lib/templates-store";
import { fullName, getPatient } from "@/lib/records";

export default async function NuevoConsentimiento({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const [p, tpls] = await Promise.all([getPatient(id), consentTemplates()]);
  if (!p) notFound();
  return (
    <>
      <p className="crumbs"><Link href="/panel/pacientes">Pacientes</Link> / <Link href={`/panel/pacientes/${p.id}?tab=consentimientos`}>{fullName(p)}</Link> / Consentimiento</p>
      <h1 style={{ marginBottom: 4 }}>Consentimiento informado</h1>
      <p className="muted" style={{ marginTop: 0 }}>Pásale el iPad o el teléfono al paciente para que lea y firme con el dedo.</p>
      {user.kind !== "pro" ? <p className="mock-banner">Los consentimientos los toma un profesional que entra con su propia clave.</p>
        : <ConsentForm patientId={p.id} templates={tpls} signer={{ name: fullName(p), rut: p.rut }} />}
    </>
  );
}
