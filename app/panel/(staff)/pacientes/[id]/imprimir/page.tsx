import Link from "next/link";
import { notFound } from "next/navigation";
import { FormView } from "@/components/ClinicalView";
import PrintButton from "@/components/PrintButton";
import { requireStaff } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/catalog";
import { clinicalAlerts } from "@/lib/clinical";
import { consentTemplates, formTemplate } from "@/lib/templates-store";
import { bookingsOfPatient, consentsOfPatient, formsOfPatient, fullName, getPatient, logClinicalAccess, notesOfPatient, photosOfPatient } from "@/lib/records";

const fmt = (d: string) => d.split("-").reverse().join("-");
const when = (iso: string) => new Date(iso).toLocaleString("es-CL", { dateStyle: "long", timeStyle: "short", timeZone: "America/Santiago" });

export default async function FichaCompleta({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const p = await getPatient(id);
  if (!p) notFound();
  if (user.kind !== "pro") return <p className="mock-banner">La ficha clínica completa solo la ve un profesional con su propia clave.</p>;
  await logClinicalAccess(user, p.id, "imprimir ficha completa");
  const [forms, consents, notes, photos, allBookings, consentTpls] = await Promise.all([
    formsOfPatient(p.id),
    consentsOfPatient(p.id),
    notesOfPatient(p.id),
    photosOfPatient(p.id),
    bookingsOfPatient(p.id),
    consentTemplates(),
  ]);
  const bookings = allBookings.filter(b => b.status === "atendida" || b.status === "confirmada");
  const alerts = await clinicalAlerts(forms);
  const tplNames = Object.fromEntries(
    await Promise.all([...new Set(forms.map(f => f.type))].map(async t => [t, (await formTemplate(t))?.name || t] as const)),
  );
  return (
    <>
      <p className="crumbs no-print"><Link href={`/panel/pacientes/${p.id}`}>Volver a la ficha</Link></p>
      <div className="no-print" style={{ marginBottom: 14 }}><PrintButton /></div>
      <article className="print-doc">
        <header>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={135} height={41} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={135} height={41} />
          <h1 style={{ fontSize: "2.2rem", margin: "8px 0 4px" }}>Ficha clínica · {fullName(p)}</h1>
          <p className="muted" style={{ margin: 0 }}>Ficha {p.ficha}{p.rut && ` · RUT ${p.rut}`}{p.birthdate && ` · nac. ${fmt(p.birthdate)}`}{p.gender && ` · ${p.gender}`}{p.phone && ` · ${p.phone}`}{p.email && ` · ${p.email}`}</p>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>{[p.address, p.comuna].filter(Boolean).join(", ")}{p.prevision && ` · ${p.prevision}`}{p.emergency && ` · emergencia: ${p.emergency}`} · impreso por {user.name} el {when(new Date().toISOString())}</p>
        </header>
        {alerts.length > 0 && <div className="alerts"><b>Atención</b>{alerts.map(a => <span key={a.label}>{a.label}{a.detail && `: ${a.detail}`}</span>)}</div>}

        <section><h2>Atenciones</h2>
          {bookings.length === 0 ? <p className="muted">Sin atenciones.</p> : (
            <table className="tbl" style={{ minWidth: 0 }}><thead><tr><th>Fecha</th><th>Tratamiento</th><th>Profesional</th><th>Estado</th></tr></thead>
              <tbody>{bookings.map(b => <tr key={b.id}><td>{fmt(b.date)} {b.start}</td><td>{b.treatmentName}</td><td>{b.professionalName}</td><td>{STATUS_LABEL[b.status]}</td></tr>)}</tbody></table>
          )}
        </section>

        {[...forms].reverse().map(f => (
          <section key={f.id} className="print-block">
            <h2>{f.template?.name || tplNames[f.type]}</h2>
            <p className="muted" style={{ marginTop: 0 }}>{when(f.createdAt)} · {f.professionalName}</p>
            <FormView form={f} />
          </section>
        ))}

        {[...consents].reverse().map(c => (
          <section key={c.id} className="print-block">
            <h2>Consentimiento: {c.procedure}</h2>
            <p className="muted" style={{ marginTop: 0 }}>{consentTpls.find(t => t.id === c.template)?.name} · {when(c.createdAt)} · {c.professionalName}</p>
            <div className="consent-body" style={{ maxHeight: "none" }}>{c.body}</div>
            <p>Fotos para la ficha: <b>{c.photoClinical ? "Sí" : "No"}</b> · Fotos para publicar: <b>{c.photoMarketing ? "Sí" : "No"}</b></p>
            <small className="muted">Firma: {c.signerName}{c.signerRut && ` · ${c.signerRut}`}</small><br />
            {c.patientSignature ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="sig-img" src={c.patientSignature} alt="Firma del paciente" />
            ) : (
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>✓ Firmado electrónicamente mediante código personal de 6 dígitos enviado al correo del paciente.</p>
            )}
          </section>
        ))}

        {notes.length > 0 && (
          <section className="print-block"><h2>Notas clínicas</h2>
            {[...notes].reverse().map(n => <article className="note" key={n.id} style={{ marginBottom: 8 }}><header><b>{n.professionalName}</b> · {when(n.createdAt)}</header>{n.text}</article>)}
          </section>
        )}

        {photos.length > 0 && (
          <section className="print-block"><h2>Fotos</h2>
            <div className="photo-grid">
              {photos.map(x => (
                <figure key={x.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/fotos-clinicas/${x.id}`} alt={`${x.label || "Foto"} ${fmt(x.takenOn)}`} style={{ width: "100%", borderRadius: 4 }} />
                  <figcaption>{x.label || "Foto"} · {fmt(x.takenOn)}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}
      </article>
    </>
  );
}
