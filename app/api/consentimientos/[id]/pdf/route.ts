import { currentUser } from "@/lib/auth";
import { buildConsentSnapshot, formatChileTimestamp, generateConsentPdf } from "@/lib/consent-pdf";
import { getProfessional } from "@/lib/db";
import { currentPatientId } from "@/lib/patient-auth";
import { fullName, getConsent, getConsentPdfBytes, getPatient, logClinicalAccess } from "@/lib/records";
import { consentTemplate } from "@/lib/templates-store";

export const dynamic = "force-dynamic";

/** Entrega el PDF inmutable del consentimiento firmado (para profesionales o para el propio paciente en /mi-ficha). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [user, patientId] = await Promise.all([currentUser(), currentPatientId()]);
  const { id } = await params;
  const c = await getConsent(id);
  if (!c) return new Response("No encontrado", { status: 404 });
  if (user?.kind !== "pro" && (!patientId || patientId !== c.patientId)) {
    return new Response("No autorizado", { status: 401 });
  }

  let bytes = await getConsentPdfBytes(id);
  const code = c.documentCode || `MAGNOLIA-CI-${c.id.slice(0, 8).toUpperCase()}`;

  // Respaldo para consentimientos históricos anteriores a la congelación automática de PDF.
  if (!bytes) {
    const [p, tpl, pro] = await Promise.all([
      getPatient(c.patientId),
      consentTemplate(c.template),
      c.professionalId ? getProfessional(c.professionalId) : Promise.resolve(null),
    ]);
    const signedAtUtc = c.signedAt || c.createdAt;
    const { snapshot, contentSha256 } = buildConsentSnapshot({
      document_code: code,
      template_id: c.template,
      template_name: tpl?.name || c.template,
      procedure: c.procedure,
      body: c.body,
      photo_authorization: { clinical: c.photoClinical, marketing: c.photoMarketing },
      patient: {
        id: c.patientId,
        ficha: p?.ficha ?? 0,
        name: p ? fullName(p) : c.signerName,
        rut: p?.rut || c.signerRut,
        email: p?.email || c.signerEmail,
      },
      professional: {
        id: c.professionalId,
        name: c.professionalName,
        title: c.professionalTitle || pro?.title || "",
        rut: c.professionalRut || pro?.rut || "",
        rnpi: c.professionalRnpi || pro?.rnpi || "",
      },
      signature: {
        method: c.patientSignature ? "PRESENCIAL_TRAZO" : "FES_EMAIL_OTP_6",
        signer_name: c.signerName,
        signer_rut: c.signerRut,
        signer_email: c.signerEmail || p?.email || "",
        signed_at_utc: signedAtUtc,
        signed_at_cl: formatChileTimestamp(signedAtUtc),
        signer_ip: c.signerIp,
        signer_user_agent: c.signerUserAgent || "No informado",
        otp_sent_at_utc: c.otpSentAt,
        otp_verified_at_utc: c.otpVerifiedAt,
        otp_email_message_id: c.otpEmailMessageId,
      },
    });
    const gen = await generateConsentPdf(snapshot, c.contentSha256 || contentSha256, {
      patientSignatureDataUrl: c.patientSignature || undefined,
      professionalSignatureDataUrl: c.professionalSignature || undefined,
    });
    bytes = Buffer.from(gen.pdfBytes);
  }

  if (user?.kind === "pro") {
    await logClinicalAccess(user, c.patientId, `descargar pdf consentimiento ${code}`);
  }

  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const safeFile = code.replace(/[^A-Za-z0-9._-]/g, "_") + ".pdf";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeFile}"`,
      "Cache-Control": "private, no-store",
      ...(c.contentSha256 ? { "X-Content-SHA256": c.contentSha256 } : {}),
      ...(c.pdfSha256 ? { "X-PDF-SHA256": c.pdfSha256 } : {}),
    },
  });
}
