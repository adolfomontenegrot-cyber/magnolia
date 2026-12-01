import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteChrome";
import { ConsentForm, FormEditor } from "@/components/ClinicalForms";
import { emailReady } from "@/lib/email";
import { consentTemplate, formTemplate } from "@/lib/templates-store";
import { fullName, getPatient, getRemoteRequest } from "@/lib/records";
import { sendConsentCodeAction, submitRemoteConsentAction, submitRemoteFormAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu ficha · Magnolia Derm", robots: { index: false, follow: false } };

function maskEmail(email: string): string {
  const [u, dom] = email.split("@");
  return dom ? `${u.slice(0, 2)}•••@${dom}` : email;
}

export default async function Firmar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await getRemoteRequest(token);
  const p = r ? await getPatient(r.patientId) : null;
  const expired = r && r.expiresAt < new Date().toISOString();
  const msg = !r || !p ? "Este enlace no es válido." : r.completedAt ? "Ya recibimos tus respuestas. ¡Gracias!" : expired ? "Este enlace venció. Pide uno nuevo a la clínica." : "";
  const baseConsent = r?.kind === "consentimiento" ? await consentTemplate(r.template) : null;
  const consent = baseConsent ? { ...baseConsent, body: r?.body || baseConsent.body } : null;
  const anamnesisTpl = r?.kind === "anamnesis" ? await formTemplate("anamnesis") : null;
  const otpEmail = p?.email && emailReady() ? maskEmail(p.email) : undefined;
  return (
    <>
      <SiteHeader compact />
      <main className="wrap" style={{ maxWidth: 820, paddingBlock: "32px 64px" }}>
        {msg || !r || !p ? <div className="panel-box"><h1 style={{ fontSize: "2rem" }}>{msg}</h1></div> : (
          <>
            <h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>{r.kind === "anamnesis" ? "Tu ficha de salud" : "Consentimiento informado"}</h1>
            {r.kind === "consentimiento" && r.documentCode && (
              <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 600, color: "var(--accent)" }}>Documento {r.documentCode}</p>
            )}
            <p className="muted" style={{ marginTop: 0 }}>
              Hola {p.firstName}. {r.kind === "anamnesis"
                ? `${r.professionalName} te pide llenar estos datos antes de tu atención. Son confidenciales y solo los ve tu profesional.`
                : `${r.professionalName} te envía este consentimiento. Léelo con calma; si tienes dudas, escríbenos antes de firmar.`}
            </p>
            {r.kind === "anamnesis"
              ? anamnesisTpl && <FormEditor patientId="" template={anamnesisTpl} bookings={[]} remote submit={submitRemoteFormAction.bind(null, token)} />
              : consent && (
                <ConsentForm
                  patientId=""
                  templates={[consent]}
                  signer={{ name: fullName(p), rut: p.rut }}
                  fixedProcedure={r.procedure}
                  otpEmail={otpEmail}
                  onSendCode={otpEmail ? sendConsentCodeAction.bind(null, token) : undefined}
                  submit={submitRemoteConsentAction.bind(null, token)}
                />
              )}
          </>
        )}
      </main>
    </>
  );
}
