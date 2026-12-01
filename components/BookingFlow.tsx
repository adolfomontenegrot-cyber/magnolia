"use client";
import { useEffect, useState, useTransition } from "react";
import { rutTyping } from "@/lib/rut";
import { createBooking, recognizeRutAction, validateCouponAction } from "@/app/reservar/actions";
import { track } from "@/lib/pixel-client";
import { clp } from "@/lib/time";

type Gateway = "flow" | "mp";

type Props = {
  treatment: { id: string; name: string; price: number; fromPrice: boolean; duration: number };
  deposit: number;
  professionals: { id: string; name: string; title: string }[];
  daysByPro: Record<string, string[]>;
  initialPro?: string;
  site?: string;
  holdMinutes: number;
  simulated: boolean;
  gateways?: Gateway[];
};

const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-CL", { ...opts, timeZone: "UTC" }).replace(".", "");

export default function BookingFlow({ treatment, deposit, professionals, daysByPro, initialPro, site, holdMinutes, simulated, gateways = [] }: Props) {
  const choose = professionals.length > 1;
  const [pro, setPro] = useState(initialPro || (choose ? "any" : professionals[0]?.id || "any"));
  const [gateway, setGateway] = useState<Gateway>(gateways[0] || "flow");
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [couponErr, setCouponErr] = useState("");
  const [checkingCoupon, startCoupon] = useTransition();
  const days = daysByPro[pro] || [];
  const [day, setDay] = useState(days[0] || "");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slotError, setSlotError] = useState("");
  const [time, setTime] = useState("");
  const [form, setForm] = useState({ rut: "", name: "", phone: "", email: "", note: "" });
  // Paciente que ya existe: con su RUT no se le vuelven a pedir los datos que ya tenemos.
  const [known, setKnown] = useState<{ firstName: string; phone: string; email: string } | null>(null);
  const recognize = async () => {
    if (form.rut.replace(/[^0-9kK]/g, "").length < 8) return;
    const r = await recognizeRutAction(form.rut);
    setKnown(r.found ? { firstName: r.firstName || "", phone: r.phone || "", email: r.email || "" } : null);
  };
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    track("ViewContent", { content_ids: [treatment.id], content_type: "product", value: deposit, currency: "CLP" });
  }, [treatment.id, deposit]);

  useEffect(() => {
    if (!day) return;
    let alive = true;
    setSlots(null); setTime(""); setSlotError("");
    fetch(`/api/slots?t=${encodeURIComponent(treatment.id)}&d=${day}&p=${encodeURIComponent(pro)}`, { cache: "no-store" })
      .then(r => r.json())
      .then(d => { if (alive) setSlots(d.slots || []); })
      .catch(() => { if (alive) { setSlots([]); setSlotError("No pudimos cargar los horarios. Revisa tu conexión."); } });
    return () => { alive = false; };
  }, [day, pro, treatment.id]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const ready = day && time && (known || form.name) && (known?.phone || form.phone) && (known?.email || form.email);

  const factor = coupon ? (100 - coupon.percent) / 100 : 1;
  const effectiveDeposit = Math.max(0, Math.round(deposit * factor));
  const effectivePrice = Math.max(0, Math.round(treatment.price * factor));
  const rest = Math.max(0, effectivePrice - effectiveDeposit);
  const isFree = effectiveDeposit === 0;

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

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const res = await createBooking({
        treatmentId: treatment.id,
        professionalId: pro,
        date: day,
        start: time,
        site,
        gateway: gateways.length ? gateway : undefined,
        couponCode: coupon?.code,
        ...form,
      });
      if (res.url) {
        if (res.id) track("InitiateCheckout", { content_ids: [treatment.id], content_type: "product", value: effectiveDeposit, currency: "CLP" }, `ic-${res.id}`);
        window.location.href = res.url;
        return;
      }
      setError(res.error || "Algo falló. Intenta de nuevo.");
      if (res.error?.includes("ocupar")) { const d = day; setDay(""); setTimeout(() => setDay(d), 0); }
    });
  }

  const n = (i: number) => (choose ? i + 1 : i);
  const pickPro = (id: string) => { setPro(id); const d = daysByPro[id] || []; setDay(d.includes(day) ? day : d[0] || ""); };
  const proName = pro === "any" ? "Cualquiera disponible" : professionals.find(p => p.id === pro)?.name || "—";

  return (
    <form className="booking-grid" onSubmit={submit}>
      <div className="panel-box">
        {choose && (
          <div className="step">
            <div className="step-title"><span className="n">1</span><h2>¿Con quién?</h2></div>
            <div className="pros" role="group" aria-label="Profesional">
              <button type="button" className="pro" aria-pressed={pro === "any"} onClick={() => pickPro("any")}>
                <b>Cualquiera disponible</b><small>Más horarios para elegir</small>
              </button>
              {professionals.map(p => (
                <button type="button" key={p.id} className="pro" aria-pressed={pro === p.id} onClick={() => pickPro(p.id)}>
                  <b>{p.name}</b><small>{p.title}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        {professionals.length === 0 && <p className="msg err">Este tratamiento todavía no tiene profesionales asignados. Escríbenos para agendar.</p>}

        <div className="step">
          <div className="step-title"><span className="n">{n(1)}</span><h2>Elige el día</h2></div>
          {days.length ? (
            <div className="days-row" role="group" aria-label="Días disponibles">
              {days.map(d => (
                <button type="button" key={d} className="dayb" aria-pressed={d === day} onClick={() => setDay(d)}>
                  <small>{dayLabel(d, { weekday: "short" })}</small>
                  <b>{Number(d.slice(8))}</b>
                  <small>{dayLabel(d, { month: "short" })}</small>
                </button>
              ))}
            </div>
          ) : <p className="muted">{pro === "any" ? "No hay días disponibles por ahora. Escríbenos y te buscamos una hora." : "No tiene días disponibles próximamente. Prueba con otra persona o con “Cualquiera disponible”."}</p>}
        </div>

        <div className="step">
          <div className="step-title"><span className="n">{n(2)}</span><h2>Elige la hora</h2></div>
          {slots === null ? <p className="muted">Buscando horarios libres…</p>
            : slotError ? <p className="msg err">{slotError}</p>
            : slots.length === 0 ? <p className="muted">No quedan horas este día. Prueba con otro.</p>
            : (
              <div className="slots" role="group" aria-label="Horas disponibles">
                {slots.map(s => <button type="button" key={s} className="slot" aria-pressed={s === time} onClick={() => setTime(s)}>{s}</button>)}
              </div>
            )}
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Duración aproximada: {treatment.duration} minutos.</p>
        </div>

        <div className="step">
          <div className="step-title"><span className="n">{n(3)}</span><h2>Tus datos</h2></div>
          <div className="form-grid">
            <div className="field full"><label htmlFor="bk-rut">RUT</label><input className="input" id="bk-rut" autoComplete="off" placeholder="12.345.678-9" value={form.rut}
              onChange={e => { setForm(f => ({ ...f, rut: rutTyping(e.target.value) })); setKnown(null); }} onBlur={recognize} /></div>
            {known && (
              <p className="full known-hello">
                Hola {known.firstName}, ya tenemos tus datos{known.phone && ` (teléfono ${known.phone}`}{known.email && `${known.phone ? ", correo" : " (correo"} ${known.email}`}{(known.phone || known.email) && ")"}.{" "}
                <button type="button" className="linkbtn" onClick={() => setKnown(null)}>¿No eres tú?</button>
              </p>
            )}
            {!known && <div className="field full"><label htmlFor="bk-name">Nombre y apellido</label><input className="input" id="bk-name" autoComplete="name" required value={form.name} onChange={set("name")} /></div>}
            {!known?.phone && <div className="field"><label htmlFor="bk-phone">Teléfono</label><input className="input" id="bk-phone" type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" required value={form.phone} onChange={set("phone")} /></div>}
            {!known?.email && <div className="field"><label htmlFor="bk-email">Correo</label><input className="input" id="bk-email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} /></div>}
            <div className="field full"><label htmlFor="bk-note">Comentario (opcional)</label><textarea className="input" id="bk-note" rows={2} value={form.note} onChange={set("note")} placeholder="Ej: primera vez, alergias, dudas" /></div>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>
            Usamos tus datos para agendar tu hora y enviarte la confirmación y el recordatorio. Más detalles en
            la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a>.
          </p>
        </div>
      </div>

      <aside className="panel-box summary" aria-label="Resumen de tu reserva">
        <h3>Tu reserva</h3>
        <dl>
          <div><dt>Tratamiento</dt><dd>{treatment.name}</dd></div>
          {professionals.length > 0 && <div><dt>Profesional</dt><dd>{proName}</dd></div>}
          <div><dt>Día</dt><dd>{day ? dayLabel(day, { weekday: "long", day: "numeric", month: "long" }) : "—"}</dd></div>
          <div><dt>Hora</dt><dd>{time || "—"}</dd></div>
          {coupon && (
            <div><dt>Descuento ({coupon.code})</dt><dd>−{coupon.percent}%</dd></div>
          )}
          {rest === 0 ? (
            <>
              <div className="total"><dt>{isFree ? "Total a pagar" : "Total a pagar online"}</dt><dd>{clp(effectiveDeposit)}</dd></div>
              <div><dt>En la clínica</dt><dd>$0 (queda pagado)</dd></div>
            </>
          ) : (
            <>
              <div><dt>Valor {treatment.fromPrice ? "desde" : "referencial"}</dt><dd>{clp(effectivePrice)}</dd></div>
              <div className="total"><dt>Pagas ahora (abono)</dt><dd>{clp(effectiveDeposit)}</dd></div>
              <div><dt>Pagas en la clínica</dt><dd>{clp(rest)}</dd></div>
            </>
          )}
        </dl>

        <div style={{ marginTop: 14 }}>
          {coupon ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "var(--accent-soft)", padding: "8px 10px", borderRadius: 4, fontSize: 13 }}>
              <span>Código <b>{coupon.code}</b> (−{coupon.percent}%)</span>
              <button type="button" className="linkbtn" onClick={() => { setCoupon(null); setCouponInput(""); setCouponErr(""); }}>Quitar</button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 6 }}>
              <label htmlFor="bk-coupon" style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>¿Tienes un código de descuento?</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="input"
                  id="bk-coupon"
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
          )}
        </div>

        {!isFree && gateways.length > 1 && (
          <div className="pay-pick" role="group" aria-label="Medio de pago">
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
        <button className="btn btn-primary" type="submit" disabled={!ready || pending} style={{ width: "100%", marginTop: 14 }}>
          {pending
            ? (isFree ? "Confirmando reserva…" : "Preparando el pago…")
            : isFree
              ? "Confirmar reserva ($0)"
              : rest === 0
                ? `Pagar ${clp(effectiveDeposit)} online`
                : `Pagar abono de ${clp(effectiveDeposit)}`}
        </button>
        <p className="msg err" role="alert" style={{ marginTop: 10 }}>{error}</p>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          {isFree
            ? "Con tu código de 100% la hora queda confirmada al instante sin pagar."
            : (
              <>
                Te guardamos la hora por {holdMinutes} minutos mientras pagas.{" "}
                {simulated
                  ? "Modo de prueba: el pago es simulado."
                  : `El pago se hace en ${gateway === "flow" ? "Flow" : "Mercado Pago"}.`}
              </>
            )}
        </p>
      </aside>
    </form>
  );
}
