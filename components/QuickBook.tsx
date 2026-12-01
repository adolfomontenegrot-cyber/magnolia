"use client";
import { useEffect, useState, useTransition } from "react";
import { quickBookAction } from "@/app/mi-hora/actions";
import { validateCouponAction } from "@/app/reservar/actions";

type Opt = { key: string; treatmentId: string; treatmentName: string; professionalId: string; professionalName: string; withPlan: boolean; detail: string; note: string };
const label = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-CL", { ...o, timeZone: "UTC" }).replace(".", "");

export default function QuickBook({ token, days, options, gateways = [] }: { token: string; days: string[]; options: Opt[]; gateways?: ("flow" | "mp")[] }) {
  const [key, setKey] = useState(options[0].key);
  const [day, setDay] = useState(days[0]);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [start, setStart] = useState("");
  const [gateway, setGateway] = useState<"flow" | "mp">(gateways[0] || "flow");
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [couponErr, setCouponErr] = useState("");
  const [checkingCoupon, startCoupon] = useTransition();
  const [msg, setMsg] = useState("");
  const [pending, run] = useTransition();
  const opt = options.find(o => o.key === key)!;
  const isFree = opt.withPlan || coupon?.percent === 100;
  const gwLabel = gateway === "flow" ? "Flow" : "Mercado Pago";

  useEffect(() => {
    let alive = true;
    setSlots(null); setStart("");
    fetch(`/api/slots?t=${opt.treatmentId}&d=${day}${opt.professionalId ? `&p=${opt.professionalId}` : ""}`, { cache: "no-store" })
      .then(r => r.json()).then(d => { if (alive) setSlots(d.slots || []); }).catch(() => alive && setSlots([]));
    return () => { alive = false; };
  }, [key, day, opt.treatmentId, opt.professionalId]);

  const applyCoupon = () => {
    setCouponErr("");
    if (!couponInput.trim()) return;
    startCoupon(async () => {
      const r = await validateCouponAction(couponInput);
      if (r.ok && r.code && r.percent) {
        setCoupon({ code: r.code, percent: r.percent });
        setCouponInput(r.code);
      } else {
        setCoupon(null);
        setCouponErr(r.error || "Código inválido.");
      }
    });
  };

  const book = () => run(async () => {
    setMsg("");
    const r = await quickBookAction(token, key, day, start, gateways.length ? gateway : undefined, coupon?.code);
    if (r.url) { window.location.href = r.url; return; }
    if (r.ok) { window.location.href = `/reservar/resultado?b=${r.ok}`; return; }
    setMsg(r.error || "Algo falló. Intenta de nuevo.");
    if (r.error?.includes("ocupar")) { const d = day; setDay(""); setTimeout(() => setDay(d), 0); }
  });

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="qb-options" role="radiogroup" aria-label="Qué quieres agendar">
        {options.map(o => (
          <button key={o.key} type="button" role="radio" aria-checked={o.key === key} className="qb-option" onClick={() => setKey(o.key)}>
            <b>{o.treatmentName}</b>
            <span>{o.detail}{o.professionalName && ` · ${o.professionalName}`}</span>
            <small>{o.note}</small>
          </button>
        ))}
      </div>
      <section className="panel-box">
        <div className="days-row" role="group" aria-label="Día">
          {days.map(d => (
            <button type="button" key={d} className="dayb" aria-pressed={d === day} onClick={() => setDay(d)}>
              <small>{label(d, { weekday: "short" })}</small><b>{Number(d.slice(8))}</b><small>{label(d, { month: "short" })}</small>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          {slots === null ? <p className="muted">Buscando horas…</p> : !slots.length ? <p className="muted">No quedan horas este día. Prueba con otro.</p> : (
            <div className="slots">{slots.map(s => <button type="button" key={s} className="slot" aria-pressed={s === start} onClick={() => setStart(s)}>{s}</button>)}</div>
          )}
        </div>
      </section>
      <div style={{ display: "grid", gap: 12, maxWidth: 420 }}>
        {!opt.withPlan && (
          coupon ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "var(--accent-soft)", padding: "8px 10px", borderRadius: 4, fontSize: 13 }}>
              <span>Código <b>{coupon.code}</b> (−{coupon.percent}%)</span>
              <button type="button" className="linkbtn" onClick={() => { setCoupon(null); setCouponInput(""); setCouponErr(""); }}>Quitar</button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 6 }}>
              <label htmlFor="qb-coupon" style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>¿Tienes un código de descuento?</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="input"
                  id="qb-coupon"
                  value={couponInput}
                  onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponErr(""); }}
                  onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } }}
                  placeholder="Ingresa tu código"
                  style={{ flex: 1, padding: "7px 10px", fontSize: 13, textTransform: "uppercase" }}
                />
                <button type="button" className="btn btn-ghost btn-sm" disabled={checkingCoupon || !couponInput.trim()} onClick={applyCoupon}>
                  {checkingCoupon ? "…" : "Aplicar"}
                </button>
              </div>
              {couponErr && <p className="msg err" style={{ margin: 0, fontSize: 12 }}>{couponErr}</p>}
            </div>
          )
        )}

        {!isFree && gateways.length > 1 && (
          <div className="pay-pick" style={{ marginTop: 0 }} role="group" aria-label="Medio de pago">
            <div className="pay-pick-lbl">Elige con qué pagar</div>
            <div className="pay-opts">
              <button type="button" className="pay-opt" aria-pressed={gateway === "flow"} onClick={() => setGateway("flow")}>
                <b>Flow</b>
                <span>Webpay · Débito / Crédito</span>
              </button>
              <button type="button" className="pay-opt" aria-pressed={gateway === "mp"} onClick={() => setGateway("mp")}>
                <b>Mercado Pago</b>
                <span>Tarjetas · Cuenta MP</span>
              </button>
            </div>
          </div>
        )}

        <button className="btn btn-primary" disabled={!start || pending} onClick={book}>
          {pending
            ? "Reservando…"
            : !start
              ? "Elige una hora"
              : isFree
                ? `Confirmar ${label(day, { weekday: "long", day: "numeric", month: "long" })} a las ${start}`
                : `Reservar y pagar abono${gateways.length > 0 ? ` con ${gwLabel}` : ""}`}
        </button>
        {msg && <p className="msg err" role="alert">{msg}</p>}
      </div>
    </div>
  );
}
