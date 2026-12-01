import { redirect } from "next/navigation";
import { disconnectGoogleAction } from "@/app/panel/actions";
import { ChangePasswordForm, StaffPushButton } from "@/components/PanelProfessionals";
import { requireStaff } from "@/lib/auth";
import { getProfessional, getProfessionalGoogleAuth } from "@/lib/db";
import { googleOAuthReady } from "@/lib/google-oauth";

export default async function MiCuentaPage() {
  const user = await requireStaff();
  if (user.kind !== "pro") redirect("/panel/profesionales");
  const p = await getProfessional(user.id);
  if (!p) redirect("/panel");
  const gAuth = await getProfessionalGoogleAuth(user.id);
  const gReady = googleOAuthReady();
  const gConnected = Boolean(gAuth?.refreshToken);
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Mi cuenta</h1>
      <p className="muted" style={{ marginTop: 0 }}>{p.name}{p.title && ` · ${p.title}`}</p>
      <div className="agenda" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <section className="panel-box">
          <h2>Google Calendar (Gmail)</h2>
          {gConnected ? (
            <>
              <p style={{ marginTop: -4, fontSize: 14 }}>
                Conectado con <strong>{gAuth?.email || p.email}</strong>.
              </p>
              <p className="muted" style={{ fontSize: 13 }}>
                Tus citas confirmadas se agregan, actualizan y cancelan automáticamente en tu Google Calendar.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                <a href="/api/auth/google" className="btn">Reconectar</a>
                <form action={disconnectGoogleAction}>
                  <button className="btn">Desconectar</button>
                </form>
              </div>
            </>
          ) : gReady ? (
            <>
              <p className="muted" style={{ marginTop: -4, fontSize: 13 }}>
                Conecta tu cuenta de Gmail para entrar sin contraseña y recibir tus citas confirmadas directamente en tu Google Calendar.
              </p>
              {!p.email && (
                <p className="muted" style={{ fontSize: 13 }}>
                  Primero pide a recepción que guarde tu correo Gmail en <strong>Profesionales</strong>.
                </p>
              )}
              <a href="/api/auth/google" className="btn btn-primary" style={{ display: "inline-block", marginTop: 8 }}>
                Conectar mi Gmail y Google Calendar
              </a>
            </>
          ) : (
            <p className="muted" style={{ marginTop: -4, fontSize: 13 }}>
              El acceso con Google aún no está configurado en el servidor.
            </p>
          )}
        </section>
        <section className="panel-box">
          <h2>Avisos en mi teléfono</h2>
          <p className="muted" style={{ marginTop: -6, fontSize: 13 }}>Para que te llegue al teléfono cuando otro profesional necesita reemplazo y tú puedes tomar la hora.</p>
          <StaffPushButton pro={p} />
          <p className="muted" style={{ fontSize: 13 }}>Tus horarios, tratamientos y foto los cambia recepción en Profesionales. Para cerrar un rato de tu agenda usa “Bloquear horario” en Mi agenda.</p>
        </section>
        <section className="panel-box">
          <h2>Cambiar mi clave</h2>
          <ChangePasswordForm />
        </section>
      </div>
    </>
  );
}
