"use client";
import { useActionState, useState } from "react";
import { requestCodeAction, verifyCodeAction, type PortalAuthState } from "@/app/mi-ficha/actions";
import { onRutInput } from "@/lib/rut";

export default function PatientPortalLogin() {
  const [reqState, reqAction, reqPending] = useActionState<PortalAuthState, FormData>(requestCodeAction, { step: "rut" });
  const [verState, verAction, verPending] = useActionState<PortalAuthState, FormData>(verifyCodeAction, { step: "code" });
  const [reset, setReset] = useState(false);

  const inCodeStep = !reset && reqState.step === "code" && verState.step !== "rut";
  const rut = reqState.rut || "";

  if (inCodeStep) {
    return (
      <form action={verAction} className="panel-box" style={{ display: "grid", gap: 14, maxWidth: 460, margin: "0 auto" }}>
        <input type="hidden" name="rut" value={rut} />
        <div>
          <h2 style={{ margin: "0 0 6px" }}>Ingresa tu código</h2>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Enviamos un código de 6 dígitos a <b>{reqState.maskedEmail}</b>. Revisa también tu carpeta de spam.
          </p>
        </div>
        <div className="field">
          <label htmlFor="pf-code">Código de 6 dígitos</label>
          <input
            className="input"
            id="pf-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            placeholder="000000"
            style={{ fontSize: 22, letterSpacing: "0.25em", textAlign: "center" }}
            autoFocus
          />
        </div>
        {verState.error && <p className="msg err" role="alert" style={{ margin: 0 }}>{verState.error}</p>}
        <button className="btn btn-primary" disabled={verPending}>{verPending ? "Verificando…" : "Entrar a mi ficha"}</button>
        <button type="button" className="linkbtn" onClick={() => setReset(true)} style={{ justifySelf: "center" }}>
          Pedir otro código o cambiar RUT
        </button>
      </form>
    );
  }

  return (
    <form
      action={fd => { setReset(false); reqAction(fd); }}
      className="panel-box"
      style={{ display: "grid", gap: 14, maxWidth: 460, margin: "0 auto" }}
    >
      <div>
        <h2 style={{ margin: "0 0 6px" }}>Acceso a tu ficha clínica</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Ingresa tu RUT y te enviaremos un código de verificación a tu correo registrado para cuidar la privacidad de tus datos de salud.
        </p>
      </div>
      <div className="field">
        <label htmlFor="pf-rut">RUT</label>
        <input
          className="input"
          id="pf-rut"
          name="rut"
          required
          onInput={onRutInput}
          defaultValue={rut}
          placeholder="12.345.678-9"
          autoFocus
        />
      </div>
      {(reqState.error || verState.error) && (
        <p className="msg err" role="alert" style={{ margin: 0 }}>{reqState.error || verState.error}</p>
      )}
      <button className="btn btn-primary" disabled={reqPending}>
        {reqPending ? "Enviando código…" : "Enviar código a mi correo"}
      </button>
    </form>
  );
}
