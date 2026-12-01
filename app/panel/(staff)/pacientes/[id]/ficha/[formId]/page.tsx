import Link from "next/link";
import { notFound } from "next/navigation";
import { FormView } from "@/components/ClinicalView";
import PrintButton from "@/components/PrintButton";
import { WhatsAppShare } from "@/components/ClinicalForms";
import { requireStaff } from "@/lib/auth";
import { formTemplate } from "@/lib/templates-store";
import { fullName, getClinicalForm, getPatient, logClinicalAccess } from "@/lib/records";

const when = (iso: string) => new Date(iso).toLocaleString("es-CL", { dateStyle: "long", timeStyle: "short", timeZone: "America/Santiago" });

export default async function VerFicha({ params }: { params: Promise<{ id: string; formId: string }> }) {
  const user = await requireStaff();
  const { id, formId } = await params;
  const [p, f] = await Promise.all([getPatient(id), getClinicalForm(formId)]);
  if (!p || !f || f.patientId !== p.id) notFound();
  if (user.kind !== "pro") return <p className="mock-banner">Las fichas clínicas solo las ven los profesionales con su propia clave.</p>;
  const tpl = f.template || await formTemplate(f.type);
  await logClinicalAccess(user, p.id, `ver ${tpl?.name.toLowerCase() || "ficha"}`);
  return (
    <>
      <p className="crumbs"><Link href="/panel/pacientes">Pacientes</Link> / <Link href={`/panel/pacientes/${p.id}?tab=fichas`}>{fullName(p)}</Link></p>
      <section className="panel-box">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={125} height={38} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={125} height={38} />
        <h1 style={{ margin: "8px 0 2px", fontSize: "2.2rem" }}>{tpl?.name}</h1>
        <p className="muted" style={{ marginTop: 0 }}>{fullName(p)} · ficha {p.ficha}{p.rut && ` · RUT ${p.rut}`} · {f.professionalName} · {when(f.createdAt)}</p>
        <FormView form={f} />
      </section>
      <div className="no-print" style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
        {f.type === "receta" && typeof f.data.texto === "string" && (
          <WhatsAppShare phone={p.phone} text={`Hola ${p.firstName}, estas son tus ${String(f.data.tipo || "indicaciones").toLowerCase()} de Magnolia Derm:\n\n${f.data.texto}\n\n${f.professionalName}`} />
        )}
        <PrintButton />
      </div>
    </>
  );
}
