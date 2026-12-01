"use server";
import { redirect } from "next/navigation";
import { emailReady, sendEmail } from "@/lib/email";
import { createPatientOtp, endPatientSession, maskEmail, startPatientSession, verifyPatientOtp } from "@/lib/patient-auth";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { findPatientByRut, fullName, logClinicalAccess } from "@/lib/records";
import { rutValid } from "@/lib/rut";

export type PortalAuthState = {
  step?: "rut" | "code";
  rut?: string;
  maskedEmail?: string;
  error?: string;
  ok?: string;
};

export async function requestCodeAction(_: PortalAuthState, fd: FormData): Promise<PortalAuthState> {
  const ip = await clientIp();
  if (tooMany(`portal-req:${ip}`, 8, 15 * 60_000)) {
    return { step: "rut", error: "Demasiados intentos. Espera unos minutos antes de pedir otro código." };
  }
  const rut = String(fd.get("rut") || "").trim();
  if (!rutValid(rut)) return { step: "rut", rut, error: "Revisa tu RUT (incluye el dígito verificador)." };

  if (!emailReady()) {
    return { step: "rut", rut, error: "El envío de códigos por correo aún no está activo. Pídenos tu ficha por WhatsApp." };
  }

  const p = await findPatientByRut(rut);
  if (!p || !p.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) {
    return {
      step: "rut",
      rut,
      error: "No encontramos una ficha con correo registrado para ese RUT. Si ya te atiendes con nosotros, escríbenos para actualizar tu correo.",
    };
  }

  const code = await createPatientOtp(p.id);
  try {
    await sendEmail({
      to: p.email,
      subject: `Tu código para ver tu ficha en Magnolia Derm: ${code}`,
      text: `Hola ${p.firstName || "paciente"},\n\nTu código de verificación para ingresar a tu ficha en Magnolia Derm · Centro de Estética & Bienestar es:\n\n${code}\n\nEste código vence en 10 minutos. Si no lo pediste tú, puedes ignorar este correo.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#4A3533;line-height:1.6">
        <h2 style="color:#8E5D58;margin-bottom:8px">Magnolia Derm · Portal del paciente</h2>
        <p>Hola <b>${p.firstName || ""}</b>, usa este código para ver tu ficha clínica:</p>
        <div style="font-size:32px;font-weight:700;letter-spacing:6px;background:#EFE7E4;color:#4A3533;padding:14px 20px;border-radius:10px;text-align:center;margin:18px 0">${code}</div>
        <p style="font-size:13px;color:#6B5350">Válido por 10 minutos. Si no lo solicitaste tú, ignora este correo.</p>
      </div>`,
    });
  } catch (e) {
    console.error("Portal OTP email:", (e as Error).message);
    return { step: "rut", rut, error: "No pudimos enviar el correo en este momento. Intenta de nuevo en unos minutos." };
  }

  return {
    step: "code",
    rut,
    maskedEmail: maskEmail(p.email),
    ok: `Te enviamos un código de 6 dígitos a ${maskEmail(p.email)}.`,
  };
}

export async function verifyCodeAction(prev: PortalAuthState, fd: FormData): Promise<PortalAuthState> {
  const ip = await clientIp();
  if (tooMany(`portal-ver:${ip}`, 15, 15 * 60_000)) {
    return { ...prev, step: "code", error: "Demasiados intentos. Espera unos minutos." };
  }
  const rut = String(fd.get("rut") || prev.rut || "").trim();
  const code = String(fd.get("code") || "").trim();
  const p = rutValid(rut) ? await findPatientByRut(rut) : null;
  if (!p) return { step: "rut", error: "Vuelve a ingresar tu RUT." };

  const res = await verifyPatientOtp(p.id, code);
  if (res === "expired") return { step: "rut", rut, error: "El código venció. Pide uno nuevo." };
  if (res === "locked") return { step: "rut", rut, error: "Demasiados intentos con ese código. Pide uno nuevo." };
  if (res !== "ok") return { ...prev, step: "code", rut, error: "El código no coincide. Revisa tu correo e inténtalo otra vez." };

  await startPatientSession(p.id);
  await logClinicalAccess({ id: `patient:${p.id}`, name: `${fullName(p)} (portal paciente)` }, p.id, "ver portal paciente");
  redirect("/mi-ficha");
}

export async function logoutPatientAction() {
  await endPatientSession();
  redirect("/mi-ficha");
}
