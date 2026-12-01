"use client";
import { useActionState, useTransition } from "react";
import { deleteCouponAction, saveCouponAction, toggleCouponAction } from "@/app/panel/actions";
import type { Coupon } from "@/lib/db";

export default function PanelCoupons({ coupons }: { coupons: Coupon[] }) {
  const [state, action, pending] = useActionState(saveCouponAction, {});
  const [busy, start] = useTransition();

  return (
    <section className="panel-box" style={{ marginTop: 24 }}>
      <h2 style={{ marginBottom: 4 }}>Códigos de descuento</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        Los pacientes pueden ingresar un código al reservar en <code>/reservar</code>. Si el descuento es de <strong>100%</strong>, la reserva se confirma gratis al instante sin pasar por Flow ni Mercado Pago.
      </p>

      {coupons.length > 0 && (
        <div className="tbl-wrap" style={{ marginBottom: 18 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Código</th>
                <th>Descuento</th>
                <th>Usos</th>
                <th>Nota</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {coupons.map(c => (
                <tr key={c.code}>
                  <td><strong><code>{c.code}</code></strong></td>
                  <td>{c.percent}%</td>
                  <td>{c.uses}{c.maxUses > 0 ? ` / ${c.maxUses}` : " (ilimitado)"}</td>
                  <td className="muted" style={{ fontSize: 13 }}>{c.note || "—"}</td>
                  <td>
                    <span className={`pill ${c.active ? "confirmada" : "atendida"}`}>
                      {c.active ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td style={{ whiteSpace: "nowrap", display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => start(() => toggleCouponAction(c.code, !c.active))}
                    >
                      {c.active ? "Desactivar" : "Activar"}
                    </button>
                    <button
                      type="button"
                      className="linkbtn danger"
                      disabled={busy}
                      onClick={() => start(() => deleteCouponAction(c.code))}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form action={action} className="form-grid" style={{ maxWidth: 680 }}>
        <div className="field">
          <label htmlFor="cp-code">Código</label>
          <input className="input" id="cp-code" name="code" placeholder="Ej: BIENVENIDA15" required style={{ textTransform: "uppercase" }} />
        </div>
        <div className="field">
          <label htmlFor="cp-pct">Descuento (%)</label>
          <input className="input" id="cp-pct" name="percent" type="number" min={1} max={100} defaultValue={10} required />
        </div>
        <div className="field">
          <label htmlFor="cp-max">Límite de usos (0 = ilimitado)</label>
          <input className="input" id="cp-max" name="maxUses" type="number" min={0} defaultValue={0} />
        </div>
        <div className="field">
          <label htmlFor="cp-note">Nota interna (opcional)</label>
          <input className="input" id="cp-note" name="note" placeholder="Ej: Promo Instagram" />
        </div>
        <div className="full" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Guardando…" : "Guardar código"}</button>
          <span className={`msg ${state?.error ? "err" : "ok"}`} role="status">{state?.error || state?.ok}</span>
        </div>
      </form>
    </section>
  );
}
