"use client";
import { useActionState } from "react";
import { onRutInput } from "@/lib/rut";
import { lookupAction } from "@/app/mi-hora/actions";

export default function QuickLookup() {
  const [state, action, pending] = useActionState(lookupAction, {});
  return (
    <form action={action} className="panel-box" style={{ display: "grid", gap: 12 }}>
      <div className="field"><label htmlFor="qk-rut">RUT</label><input className="input" id="qk-rut" name="rut" onInput={onRutInput} required placeholder="12.345.678-9" autoComplete="off" /></div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Buscando…" : "Ver mis horas"}</button>
      <p className="msg err" role="alert">{state?.error}</p>
    </form>
  );
}
