import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { formatChileTimestamp } from "@/lib/consent-pdf";
import { consentTemplates } from "@/lib/templates-store";
import { fullName, getConsent, getPatient, logClinicalAccess } from "@/lib/records";

export default async function VerConsentimiento({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const user = await requireStaff();
  const { id, cid } = await params;
  const [p, c, tpls] = await Promise.all([getPatient(id), getConsent(cid), consentTemplates()]);
  if (!p || !c || c.patientId !== p.id) notFound();
  if (user.kind !== "pro") return <p className="mock-banner">Los consentimientos solo los ven los profesionales con su propia clave.</p>;
  await logClinicalAccess(user, p.id, `ver consentimiento ${c.documentCode || c.id}`);

  const signedAtCl = formatChileTimestamp(c.signedAt || c.createdAt);
  const pdfHref = c.pdfUrl || `/api/consentimientos/${c.id}/pdf`;
  const proCreds = [c.professionalTitle, c.professionalRut ? `RUT ${c.professionalRut}` : "", c.professionalRnpi ? `RNPI-SIS ${c.professionalRnpi}` : ""].filter(Boolean).join(" · ");

  return (
    <>
      <p className="crumbs no-print">
        <Link href="/panel/pacientes">Pacientes</Link> / <Link href={`/panel/pacientes/${p.id}?tab=consentimientos`}>{fullName(p)}</Link>
      </p>

      <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <a className="btn btn-primary btn-sm" href={pdfHref}>Descargar PDF firmado</a>
        <a className="btn btn-ghost btn-sm" href={`${pdfHref}?inline=1`} target="_blank" rel="noopener">Abrir PDF en pestaña</a>
        {c.documentCode && (
          <span className="pill" style={{ background: "var(--bg)", border: "1px solid var(--line)", fontWeight: 600 }}>
            {c.documentCode} · {c.status} (Inmutable)
          </span>
        )}
      </div>

      <section className="panel-box" style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={125} height={38} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={125} height={38} />
          </div>
          <div style={{ textAlign: "right", fontSize: 13 }}>
            {c.documentCode && <div><b>{c.documentCode}</b></div>}
            <div className="muted">{signedAtCl}</div>
          </div>
        </div>

        <div>
          <h1 style={{ margin: 0, fontSize: "2.1rem" }}>Consentimiento informado</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{tpls.find(t => t.id === c.template)?.name || c.template}</p>
        </div>

        <div style={{ display: "grid", gap: 6, padding: 12, borderRadius: 6, background: "var(--bg)", border: "1px solid var(--line)", fontSize: 14 }}>
          <div><b>Paciente:</b> {fullName(p)} · Ficha N° {p.ficha}{p.rut && ` · RUT ${p.rut}`}{c.signerEmail && ` · ${c.signerEmail}`}</div>
          <div><b>Profesional tratante:</b> {c.professionalName}{proCreds && ` (${proCreds})`}</div>
          <div><b>Procedimiento:</b> {c.procedure}</div>
        </div>

        <div className="consent-body" style={{ maxHeight: "none" }}>{c.body}</div>

        <div style={{ padding: 12, borderRadius: 6, border: "1px solid var(--line)", fontSize: 14 }}>
          <b>Autorización de registro fotográfico</b>
          <p style={{ margin: "6px 0 0" }}>
            Uso clínico (ficha y seguimiento): <b>{c.photoClinical ? "Autorizo (Sí)" : "No autorizo (No)"}</b>
            {" · "}
            Publicación en redes sociales y web: <b>{c.photoMarketing ? "Autorizo (Sí)" : "No autorizo (No)"}</b>
          </p>
        </div>

        <div style={{ padding: 14, borderRadius: 6, border: "1px solid var(--accent)", background: "var(--bg)", display: "grid", gap: 8, fontSize: 13 }}>
          <div style={{ fontWeight: 700, color: "var(--accent)", letterSpacing: ".03em" }}>
            CERTIFICADO DE FIRMA ELECTRÓNICA SIMPLE · LEY 19.799 Y LEY 20.584
          </div>
          <div><b>Firmante:</b> {c.signerName}{c.signerRut && ` · RUT ${c.signerRut}`}</div>
          <div>
            <b>Método:</b>{" "}
            {c.patientSignature
              ? "Firma manuscrita digital capturada"
              : "Firma Electrónica Simple (FES) validada mediante código personal OTP de 6 dígitos enviado al correo del paciente"}
          </div>
          {c.signerEmail && <div><b>Correo verificado:</b> {c.signerEmail}</div>}
          <div><b>Fecha y hora exacta (Chile):</b> {signedAtCl} <span className="muted">(UTC: {c.signedAt || c.createdAt})</span></div>
          {(c.signerIp || c.signerUserAgent) && (
            <div><b>IP / Dispositivo:</b> {c.signerIp || "—"} · {c.signerUserAgent || "—"}</div>
          )}
          {c.otpSentAt && (
            <div>
              <b>OTP enviado:</b> {formatChileTimestamp(c.otpSentAt)}
              {c.otpVerifiedAt && <> · <b>Validado:</b> {formatChileTimestamp(c.otpVerifiedAt)}</>}
              {c.otpEmailMessageId && <> · <span className="muted">ID correo: {c.otpEmailMessageId}</span></>}
            </div>
          )}
          {c.patientCopySentAt && (
            <div>
              <b>Copia PDF enviada al paciente:</b> {formatChileTimestamp(c.patientCopySentAt)}
              {c.patientCopyMessageId && <> · <span className="muted">ID correo: {c.patientCopyMessageId}</span></>}
            </div>
          )}
          {c.contentSha256 && (
            <div style={{ wordBreak: "break-all" }}>
              <b>Hash contenido (SHA-256):</b> <code style={{ fontSize: 12 }}>{c.contentSha256}</code>
            </div>
          )}
          {c.pdfSha256 && (
            <div style={{ wordBreak: "break-all" }}>
              <b>Hash archivo PDF (SHA-256):</b> <code style={{ fontSize: 12 }}>{c.pdfSha256}</code>
            </div>
          )}

          {(c.patientSignature || c.professionalSignature) && (
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 6 }}>
              {c.patientSignature && (
                <div>
                  <small className="muted">Firma del paciente</small><br />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="sig-img" src={c.patientSignature} alt="Firma del paciente" />
                </div>
              )}
              {c.professionalSignature && (
                <div>
                  <small className="muted">Firma del/la profesional: {c.professionalName}</small><br />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="sig-img" src={c.professionalSignature} alt="Firma del profesional" />
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
