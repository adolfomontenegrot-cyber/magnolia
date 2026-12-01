"use server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClinician } from "@/lib/auth";
import { readFormData, signature } from "@/lib/clinical-parse";
import { buildConsentSnapshot, formatChileTimestamp, generateConsentPdf, summarizeUserAgent } from "@/lib/consent-pdf";
import { consentTemplate, formTemplate } from "@/lib/templates-store";
import { getProfessional, uploadsDir } from "@/lib/db";
import { consumeFromForm } from "@/lib/inventory";
import { baseUrl } from "@/lib/clinic";
import { emailReady, sendEmail } from "@/lib/email";
import { simpleEmail } from "@/lib/emails/staff";
import { clientIp } from "@/lib/ratelimit";
import {
  addClinicalForm, addConsent, addPhoto, createRemoteRequest, fullName, getPatient, getPhoto,
  hidePhoto, logClinicalAccess, markConsentPatientCopySent, nextConsentDocumentCode,
} from "@/lib/records";
import { formatRut, rutValid } from "@/lib/rut";
import { isValidDate, todayCL } from "@/lib/time";

type Result = { error?: string; ok?: string };
const str = (fd: FormData, k: string, max = 2000) => String(fd.get(k) || "").trim().slice(0, max);

async function clinician(): Promise<{ id: string; name: string } | string> {
  try { return await requireClinician(); } catch (e) { return (e as Error).message; }
}

function clinicalDir() {
  const dir = path.join(uploadsDir(), "clinico");
  return fs.mkdir(dir, { recursive: true }).then(() => dir);
}

export async function saveFormAction(patientId: string, type: string, _: unknown, fd: FormData): Promise<Result> {
  const user = await clinician();
  if (typeof user === "string") return { error: user };
  const t = await formTemplate(type);
  if (!t || !(await getPatient(patientId))) return { error: "No encontramos esa ficha." };
  const data = readFormData(t, fd);
  if (!Object.keys(data).length) return { error: "La ficha está vacía." };
  const formId = await addClinicalForm({ patientId, bookingId: str(fd, "bookingId", 60), type: t.id, data, professionalId: user.id, professionalName: user.name, template: t });
  const rows = Object.values(data).filter(Array.isArray).flat().filter((r): r is { zona: string; producto: string; cantidad: string; lote: string; obs: string } => typeof r === "object" && r !== null && "lote" in r);
  if (rows.length) await consumeFromForm(rows, { patientId, formId, createdBy: user.name, date: todayCL() });
  await logClinicalAccess(user, patientId, `escribir ${t.name.toLowerCase()}`);
  revalidatePath(`/panel/pacientes/${patientId}`);
  redirect(`/panel/pacientes/${patientId}?tab=fichas#clinica`);
}

export async function saveConsentAction(patientId: string, _: unknown, fd: FormData): Promise<Result> {
  const user = await clinician();
  if (typeof user === "string") return { error: user };
  const p = await getPatient(patientId);
  if (!p) return { error: "No encontramos esa ficha." };
  const t = await consentTemplate(str(fd, "template", 40));
  if (!t) return { error: "Elige el tipo de consentimiento." };
  const procedure = str(fd, "procedure", 300);
  if (!procedure) return { error: "Escribe el procedimiento (por ejemplo: toxina botulínica en tercio superior)." };
  const signerName = str(fd, "signerName", 120);
  const rut = str(fd, "signerRut", 20);
  if (!signerName) return { error: "Escribe el nombre de quien firma." };
  if (rut && !rutValid(rut)) return { error: "El RUT no es válido." };
  const patientSignature = signature(fd, "patientSignature");
  if (!patientSignature) return { error: "Falta la firma del paciente." };
  const professionalSignature = signature(fd, "professionalSignature");
  const photoClinical = fd.get("photoClinical") === "on";
  const photoMarketing = fd.get("photoMarketing") === "on";
  const formattedRut = rut ? formatRut(rut) : "";
  const signedAtUtc = new Date().toISOString();
  const signedAtCl = formatChileTimestamp(signedAtUtc);
  const ip = await clientIp();
  const h = await headers();
  const uaSummary = summarizeUserAgent(h.get("user-agent") || "");
  const [documentCode, pro] = await Promise.all([
    nextConsentDocumentCode(),
    getProfessional(user.id),
  ]);

  const { snapshot, snapshotJson, contentSha256 } = buildConsentSnapshot({
    document_code: documentCode,
    template_id: t.id,
    template_name: t.name,
    procedure,
    body: t.body,
    photo_authorization: { clinical: photoClinical, marketing: photoMarketing },
    patient: { id: p.id, ficha: p.ficha, name: fullName(p), rut: p.rut || formattedRut, email: p.email },
    professional: {
      id: user.id,
      name: user.name,
      title: pro?.title || "",
      rut: pro?.rut || "",
      rnpi: pro?.rnpi || "",
    },
    signature: {
      method: "PRESENCIAL_TRAZO",
      signer_name: signerName,
      signer_rut: formattedRut,
      signer_email: p.email,
      signed_at_utc: signedAtUtc,
      signed_at_cl: signedAtCl,
      signer_ip: ip,
      signer_user_agent: uaSummary,
      otp_sent_at_utc: "",
      otp_verified_at_utc: "",
      otp_email_message_id: "",
    },
  });

  const { pdfBytes, pdfSha256 } = await generateConsentPdf(snapshot, contentSha256, {
    patientSignatureDataUrl: patientSignature,
    professionalSignatureDataUrl: professionalSignature || undefined,
  });

  const id = crypto.randomUUID();
  await addConsent({
    id,
    patientId,
    template: t.id,
    procedure,
    body: t.body,
    photoClinical,
    photoMarketing,
    signerName,
    signerRut: formattedRut,
    patientSignature,
    professionalSignature,
    professionalId: user.id,
    professionalName: user.name,
    documentCode,
    signedContentSnapshot: snapshotJson,
    contentSha256,
    pdfSha256,
    signedAt: signedAtUtc,
    signerIp: ip,
    signerUserAgent: uaSummary,
    signerEmail: p.email,
    pdfStorageKey: `pg:consents/${documentCode}.pdf`,
    pdfUrl: `/api/consentimientos/${id}/pdf`,
    pdfBytes,
    professionalTitle: pro?.title || "",
    professionalRut: pro?.rut || "",
    professionalRnpi: pro?.rnpi || "",
  });

  if (p.email && emailReady()) {
    const copyMail = simpleEmail({
      greeting: `Hola ${p.firstName}:`,
      paragraphs: [
        `Adjuntamos la copia oficial en PDF de tu consentimiento informado para ${procedure}.`,
        `Código de documento: ${documentCode}`,
        `Fecha y hora (Chile): ${signedAtCl}`,
        `Hash de integridad SHA-256: ${contentSha256}`,
      ],
      footnote: "Documento emitido por Magnolia Derm conforme a la Ley 19.799 y Ley 20.584.",
    });
    try {
      const sent = await sendEmail({
        to: p.email,
        subject: `Copia de tu consentimiento firmado (${documentCode}) · Magnolia Derm`,
        ...copyMail,
        attachments: [{ filename: `${documentCode}.pdf`, content: pdfBytes, contentType: "application/pdf" }],
        idempotencyKey: `consent-copy-${id}`,
      });
      await markConsentPatientCopySent(id, new Date().toISOString(), sent.id);
    } catch (e) {
      console.error("Error enviando copia PDF de consentimiento presencial", id, (e as Error).message);
    }
  }

  await logClinicalAccess(user, patientId, `firmar consentimiento ${documentCode}`);
  revalidatePath(`/panel/pacientes/${patientId}`);
  redirect(`/panel/pacientes/${patientId}/consentimiento/${id}`);
}

const PHOTO_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function uploadPhotoAction(patientId: string, fd: FormData): Promise<Result> {
  const user = await clinician();
  if (typeof user === "string") return { error: user };
  if (!(await getPatient(patientId))) return { error: "No encontramos esa ficha." };
  const file = fd.get("photo");
  if (!(file instanceof File) || !file.size) return { error: "Elige una foto." };
  const ext = PHOTO_EXT[file.type];
  if (!ext) return { error: "La foto debe ser JPG, PNG o WEBP." };
  if (file.size > 5.5 * 1024 * 1024) return { error: "La foto pesa demasiado." };
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(await clinicalDir(), name), Buffer.from(await file.arrayBuffer()));
  const takenOn = str(fd, "takenOn", 10);
  await addPhoto({ patientId, file: name, takenOn: isValidDate(takenOn) ? takenOn : todayCL(), label: str(fd, "label", 80), uploadedBy: user.name });
  await logClinicalAccess(user, patientId, "subir foto");
  revalidatePath(`/panel/pacientes/${patientId}`);
  return { ok: "Foto subida." };
}

export async function hidePhotoAction(photoId: string) {
  const user = await clinician();
  if (typeof user === "string") return;
  const p = await getPhoto(photoId);
  if (!p) return;
  await hidePhoto(photoId, user.name);
  await logClinicalAccess(user, p.patientId, "quitar foto");
  revalidatePath(`/panel/pacientes/${p.patientId}`);
}

export async function createRemoteAction(
  patientId: string,
  _: unknown,
  fd: FormData,
): Promise<{ error?: string; url?: string; wa?: string; emailSent?: boolean; emailNote?: string; openWa?: boolean }> {
  const user = await clinician();
  if (typeof user === "string") return { error: user };
  const p = await getPatient(patientId);
  if (!p) return { error: "No encontramos esa ficha." };
  const kind = fd.get("kind") === "consentimiento" ? "consentimiento" : "anamnesis";
  const template = str(fd, "template", 40), procedure = str(fd, "procedure", 300);
  const customBody = kind === "consentimiento" ? str(fd, "body", 12000) : "";
  const channel = str(fd, "channel", 20) || "whatsapp";
  if (kind === "consentimiento" && (!(await consentTemplate(template)) || !procedure)) {
    return { error: "Elige el tipo y escribe el procedimiento." };
  }
  const r = await createRemoteRequest({
    patientId, kind, template, procedure,
    professionalId: user.id, professionalName: user.name,
    body: customBody,
  });
  await logClinicalAccess(user, patientId, `enviar ${kind} a distancia${r.documentCode ? ` (${r.documentCode})` : ""}`);
  const url = `${baseUrl()}/firmar/${r.token}`;
  const msg = kind === "anamnesis"
    ? `Hola ${p.firstName}, antes de tu atención en Magnolia Derm, ¿puedes llenar tu ficha de salud? Toma 3 minutos: ${url}`
    : `Hola ${p.firstName}, te envío el consentimiento informado (${r.documentCode}) para ${procedure}. Léelo con calma y fírmalo aquí: ${url}`;
  let d = p.phone.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  const wa = `https://wa.me/${d.length >= 10 ? d : ""}?text=${encodeURIComponent(msg)}`;

  let emailSent = false;
  let emailNote = "";
  if (channel === "email") {
    if (!p.email) {
      emailNote = "Este paciente no tiene correo guardado en su ficha. Puedes enviarlo por WhatsApp o copiar el enlace.";
    } else if (!emailReady()) {
      emailNote = "El envío automático de correos (Resend) aún no está configurado en Railway. Puedes copiar el enlace o enviarlo por WhatsApp.";
    } else {
      const m = simpleEmail({
        greeting: `Hola ${p.firstName}:`,
        paragraphs: kind === "anamnesis"
          ? [`${user.name} te pide llenar tu ficha de salud antes de tu atención en Magnolia Derm.`]
          : [
              `${user.name} te envía el consentimiento informado para ${procedure}.`,
              ...(r.documentCode ? [`Código de documento: ${r.documentCode}`] : []),
              "Léelo con calma y fírmalo electrónicamente con tu código personal:",
            ],
        buttons: [{ label: kind === "anamnesis" ? "Llenar ficha de salud" : "FIRMAR DOCUMENTO", href: url, primary: true }],
        footnote: "Este enlace es personal, de un solo uso y válido por 7 días. Al firmar recibirás una copia en PDF en este mismo correo.",
      });
      try {
        await sendEmail({
          to: p.email,
          subject: kind === "anamnesis"
            ? "Tu ficha de salud · Magnolia Derm"
            : `Consentimiento informado · ${procedure}${r.documentCode ? ` (${r.documentCode})` : ""} · Magnolia Derm`,
          ...m,
          idempotencyKey: `remote-${r.token}`,
        });
        emailSent = true;
        emailNote = `Enviado por correo a ${p.email}${r.documentCode ? ` (${r.documentCode})` : ""}.`;
      } catch (e) {
        console.error("Correo consentimiento remoto", patientId, (e as Error).message);
        emailNote = "No pudimos enviar el correo en este momento. Puedes copiar el enlace o enviarlo por WhatsApp.";
      }
    }
  }

  revalidatePath(`/panel/pacientes/${patientId}`);
  return { url, wa, emailSent, emailNote, openWa: channel === "whatsapp" };
}
