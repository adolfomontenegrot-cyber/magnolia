"use client";
import { useActionState } from "react";
import { login } from "@/app/panel/actions";

export default function LoginForm({
  pros,
  googleReady = false,
  initialError = "",
}: {
  pros: { id: string; name: string }[];
  googleReady?: boolean;
  initialError?: string;
}) {
  const [state, action, pending] = useActionState(login, { error: "" });
  const errorMsg = state?.error || initialError;
  return (
    <main className="wrap">
      <div className="login panel-box">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={170} height={52} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={170} height={52} />
        <h1 style={{ fontSize: 32, margin: "18px 0 6px" }}>Panel interno</h1>
        <p className="muted" style={{ marginTop: 0 }}>Acceso para el equipo de Magnolia Derm.</p>
        {googleReady && (
          <>
            <a
              href="/api/auth/google"
              className="btn"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                width: "100%",
                marginBottom: 14,
              }}
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              Entrar con Google (Gmail)
            </a>
            <div className="muted" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, margin: "4px 0 14px" }}>
              <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
              <span>o con contraseña</span>
              <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
            </div>
          </>
        )}
        <form action={action} style={{ display: "grid", gap: 12 }}>
          {pros.length > 0 && (
            <div className="field"><label htmlFor="who">Quién entra</label>
              <select className="select" id="who" name="who" defaultValue="admin">
                <option value="admin">Recepción (clave general)</option>
                {pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}
          <div className="field"><label htmlFor="pw">Contraseña</label><input className="input" id="pw" name="password" type="password" autoComplete="current-password" required autoFocus={!googleReady} /></div>
          <button className="btn btn-primary" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
          <p className="msg err" role="alert">{errorMsg}</p>
        </form>
      </div>
    </main>
  );
}
