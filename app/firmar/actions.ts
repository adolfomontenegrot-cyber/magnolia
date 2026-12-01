"use server";
import crypto from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { readFormData, signature } from "@/lib/clinical-parse";
import { buildConsentSnapshot, formatChileTimestamp, generateConsentPdf, summarizeUserAgent } from "@/lib/consent-pdf";
import { getProfessional } from "@/lib/db";
import { emailReady, sendEmail } from "@/lib/email";
import { simpleEmail } from "@/lib/emails/staff";
import { consentTemplate, formTemplate } from "@/lib/templates-store";
import {
  addClinicalForm, addConsent, completeRemoteRequest, fullName, getPatient, getRemoteRequest,
  logClinicalAccess, markConsentPatientCopySent, nextConsentDocumentCode, setRemoteResult, setRemoteVerifyCode,
} from "@/lib/records";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { formatRut, rutValid } from "@/lib/rut";

type Result = { error?: string; ok?: string };
const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) || "").trim().slice(0, max);

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function maskEmail(email: string): string {
  const [u, dom] = email.split("@");
  if (!dom) return email;
  return `${u.slice(0, 2)}•••@${dom}`;
}

async function openRequest(token: string, kind: "anamnesis" | "consentimiento") {
  if (tooMany(`firmar:${await clientIp()}`, 20, 60 * 60_000)) return "Demasiados intentos. Prueba más tarde.";
  const r = await getRemoteRequest(token);
  if (!r || r.kind !== kind) return "Este enlace no es válido.";
  if (r.completedAt) return "Este enlace ya se usó. Gracias.";
  if (r.expiresAt < new Date().toISOString()) return "Este enlace venció. Pide uno nuevo a la clínica.";
  if (!(await getPatient(r.patientId))) return "Este enlace no es válido.";
  return r;
}

/** Envía un código de 6 dígitos directamente al correo personal del paciente (la clínica nunca ve este código). */
export async function sendConsentCodeAction(token: string): Promise<Result> {
  if (tooMany(`consent-otp:${token}`, 4, 15 * 60_000)) return { error: "Ya enviamos varios códigos. Espera unos minutos." };
  const r = await openRequest(token, "consentimiento");
  if (typeof r === "string") return { error: r };
  const p = await getPatient(r.patientId);
  if (!p?.email) return { error: "Tu ficha no tiene correo registrado. Pide en recepción que lo agreguen." };
  if (!emailReady()) return { error: "El envío de códigos por correo aún no está configurado en el servidor." };

  const code = String(crypto.randomInt(100000, 1000000));
  const sentAt = new Date().toISOString();
  const docLabel = r.documentCode ? ` (${r.documentCode})` : "";
  const m = simpleEmail({
    greeting: `Hola ${p.firstName}:`,
    paragraphs: [
      `Tu código personal para firmar electrónicamente el consentimiento informado de ${r.procedure}${docLabel} en Magnolia Derm es:`,
      `${code}`,
      "No compartas este código con nadie: solo tú lo recibes para validar tu firma electrónica simple (Ley 19.799).",
    ],
    footnote: "Si no solicitaste este código, puedes ignorar este correo.",
  });
  let messageId = "";
  try {
    const sent = await sendEmail({
      to: p.email,
      subject: `Tu código de firma Magnolia Derm: ${code}`,
      ...m,
    });
    messageId = sent.id;
  } catch (e) {
    console.error("Error enviando OTP consentimiento", token, (e as Error).message);
    return { error: "No pudimos enviar el correo en este momento. Intenta de nuevo en unos segundos." };
  }
  await setRemoteVerifyCode(token, code, { sentAt, messageId });
  return { ok: `Enviamos un código de 6 dígitos a ${maskEmail(p.email)}. Revisa tu bandeja (o spam).` };
}

export async function submitRemoteFormAction(token: string, _: unknown, fd: FormData): Promise<Result> {
  const r = await openRequest(token, "anamnesis");
  if (typeof r === "string") return { error: r };
  const t = (await formTemplate("anamnesis"))!;
  const data = readFormData(t, fd, { skipProfessional: true });
  if (!data["firma-paciente"]) return { error: "Falta tu firma al final." };
  if (!(await completeRemoteRequest(token, ""))) return { error: "Este enlace ya se usó. Gracias." };
  const formId = await addClinicalForm({ patientId: r.patientId, bookingId: "", type: t.id, data, professionalId: r.professionalId, professionalName: `${r.professionalName} (llenada por el paciente)`, template: t });
  await setRemoteResult(token, formId);
  await logClinicalAccess({ id: "paciente", name: "Paciente (enlace)" }, r.patientId, "llenar anamnesis a distancia");
  revalidatePath(`/panel/pacientes/${r.patientId}`);
  return { ok: "¡Listo! Recibimos tu ficha. Nos vemos en la clínica." };
}

export async function submitRemoteConsentAction(token: string, _: unknown, fd: FormData): Promise<Result> {
  const r = await openRequest(token, "consentimiento");
  if (typeof r === "string") return { error: r };
  const [t, p, pro] = await Promise.all([
    consentTemplate(r.template),
    getPatient(r.patientId),
    r.professionalId ? getProfessional(r.professionalId) : Promise.resolve(null),
  ]);
  if (!t || !p) return { error: "Este enlace no es válido." };

  const mustVerify = Boolean(emailReady() && p.email);
  if (mustVerify) {
    if (!r.verifyCode) {
      return { error: "Primero aprieta “Enviar código” e ingresa los 6 dígitos que recibas en tu correo." };
    }
    const entered = str(fd, "verifyCode", 12).replace(/\D/g, "");
    if (!entered || !safeEqual(entered, r.verifyCode)) {
      return { error: "El código de 6 dígitos no coincide. Revisa tu correo o pide uno nuevo." };
    }
  }

  const signerName = str(fd, "signerName", 120), rut = str(fd, "signerRut", 20);
  if (!signerName) return { error: "Escribe tu nombre." };
  if (rut && !rutValid(rut)) return { error: "Revisa tu RUT." };
  const patientSignature = mustVerify ? "" : signature(fd, "patientSignature");
  if (!mustVerify && !patientSignature) return { error: "Falta tu firma." };

  // Bloqueo atómico: garantiza que este enlace no pueda firmarse dos veces.
  if (!(await completeRemoteRequest(token, ""))) return { error: "Este enlace ya se usó. Gracias." };

  const signedAtUtc = new Date().toISOString();
  const signedAtCl = formatChileTimestamp(signedAtUtc);
  const ip = await clientIp();
  const h = await headers();
  const uaSummary = summarizeUserAgent(h.get("user-agent") || "");
  const documentCode = r.documentCode || (await nextConsentDocumentCode());
  const cleanBody = r.body || t.body;
  const formattedRut = rut ? formatRut(rut) : "";
  const photoClinical = fd.get("photoClinical") === "on";
  const photoMarketing = fd.get("photoMarketing") === "on";

  const { snapshot, snapshotJson, contentSha256 } = buildConsentSnapshot({
    document_code: documentCode,
    template_id: t.id,
    template_name: t.name,
    procedure: r.procedure,
    body: cleanBody,
    photo_authorization: { clinical: photoClinical, marketing: photoMarketing },
    patient: {
      id: p.id,
      ficha: p.ficha,
      name: fullName(p),
      rut: p.rut || formattedRut,
      email: p.email,
    },
    professional: {
      id: r.professionalId,
      name: r.professionalName,
      title: pro?.title || "",
      rut: pro?.rut || "",
      rnpi: pro?.rnpi || "",
    },
    signature: {
      method: mustVerify ? "FES_EMAIL_OTP_6" : "REMOTO_TRAZO",
      signer_name: signerName,
      signer_rut: formattedRut,
      signer_email: p.email,
      signed_at_utc: signedAtUtc,
      signed_at_cl: signedAtCl,
      signer_ip: ip,
      signer_user_agent: uaSummary,
      otp_sent_at_utc: mustVerify ? r.otpSentAt : "",
      otp_verified_at_utc: mustVerify ? signedAtUtc : "",
      otp_email_message_id: mustVerify ? r.otpEmailMessageId : "",
    },
  });

  const { pdfBytes, pdfSha256 } = await generateConsentPdf(snapshot, contentSha256, {
    patientSignatureDataUrl: patientSignature || undefined,
  });

  const consentId = crypto.randomUUID();
  const pdfStorageKey = `pg:consents/${documentCode}.pdf`;
  const pdfUrl = `/api/consentimientos/${consentId}/pdf`;

  await addConsent({
    id: consentId,
    patientId: r.patientId,
    template: t.id,
    procedure: r.procedure,
    body: cleanBody,
    photoClinical,
    photoMarketing,
    signerName,
    signerRut: formattedRut,
    patientSignature,
    professionalSignature: "",
    professionalId: r.professionalId,
    professionalName: r.professionalName,
    documentCode,
    signedContentSnapshot: snapshotJson,
    contentSha256,
    pdfSha256,
    signedAt: signedAtUtc,
    signerIp: ip,
    signerUserAgent: uaSummary,
    signerEmail: p.email,
    otpSentAt: mustVerify ? r.otpSentAt : "",
    otpVerifiedAt: mustVerify ? signedAtUtc : "",
    otpEmailMessageId: mustVerify ? r.otpEmailMessageId : "",
    pdfStorageKey,
    pdfUrl,
    pdfBytes,
    professionalTitle: pro?.title || "",
    professionalRut: pro?.rut || "",
    professionalRnpi: pro?.rnpi || "",
  });

  await setRemoteResult(token, consentId);
  await logClinicalAccess({ id: "paciente", name: "Paciente (FES)" }, r.patientId, `firmar consentimiento ${documentCode}`);

  // Correo automático post-firma con copia PDF inmutable adjunta al paciente.
  let copySent = false;
  if (p.email && emailReady()) {
    const copyMail = simpleEmail({
      greeting: `Hola ${p.firstName}:`,
      paragraphs: [
        `Confirmamos la firma electrónica de tu consentimiento informado para ${r.procedure}.`,
        `Código de documento: ${documentCode}`,
        `Fecha y hora (Chile): ${signedAtCl}`,
        `Hash de integridad SHA-256: ${contentSha256}`,
        "Adjuntamos tu copia oficial en formato PDF. Consérvala como respaldo personal de este documento.",
      ],
      footnote: "Documento emitido por Magnolia Derm conforme a la Ley 19.799 y Ley 20.584.",
    });
    try {
      const sent = await sendEmail({
        to: p.email,
        subject: `Copia de tu consentimiento firmado (${documentCode}) · Magnolia Derm`,
        ...copyMail,
        attachments: [{ filename: `${documentCode}.pdf`, content: pdfBytes, contentType: "application/pdf" }],
        idempotencyKey: `consent-copy-${consentId}`,
      });
      await markConsentPatientCopySent(consentId, new Date().toISOString(), sent.id);
      copySent = true;
    } catch (e) {
      console.error("Error enviando copia PDF de consentimiento al paciente", consentId, (e as Error).message);
    }
  }

  revalidatePath(`/panel/pacientes/${r.patientId}`);
  return {
    ok: copySent
      ? `¡Listo! Tu consentimiento ${documentCode} quedó firmado y enviamos tu copia oficial en PDF a ${maskEmail(p.email)}.`
      : `¡Listo! Recibimos tu consentimiento firmado (${documentCode}).`,
  };
}
