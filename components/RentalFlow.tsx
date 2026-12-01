"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { createRental } from "@/app/arriendo/actions";
import { clp, toHHMM, toMin } from "@/lib/time";

type Start = { start: string; maxHours: number };
const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-CL", { ...opts, timeZone: "UTC" }).replace(".", "");

/** Arriendo del sillón: día → hora de inicio → horas → datos → pago. Mismo estilo que la reserva de pacientes. */
type Availability = { dates: string[]; free: Record<string, string[]>; open: string; close: string };

/** Calendario semanal: cada hora del sillón, libre u ocupada. Tocar una hora libre la deja elegida abajo. */
function WeekAvailability({ a, selected, onPick }: { a: Availability; selected: { day: string; start: string }; onPick: (day: string, start: string) => void }) {
  const [week, setWeek] = useState(0);
  const weeks = Math.ceil(a.dates.length / 7);
  const dates = a.dates.slice(week * 7, week * 7 + 7);
  const hours: number[] = [];
  for (let m = toMin(a.open) - (toMin(a.open) % 60); m < toMin(a.close); m += 60) hours.push(m);
  const state = (d: string, m: number) => {
    const f = a.free[d] || [];
    const h1 = f.includes(toHHMM(m)), h2 = f.includes(toHHMM(m + 30));
    return h1 && h2 ? "free" : h1 || h2 ? "half" : "busy";
  };
  return (
    <section className="panel-box avail" aria-label="Disponibilidad del sillón">
      <div className="avail-head">
        <h2 style={{ margin: 0 }}>Disponibilidad</h2>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={week === 0} onClick={() => setWeek(w => w - 1)} aria-label="Semana anterior">‹</button>
          <span className="muted" style={{ fontSize: 13, minWidth: 120, textAlign: "center" }}>
            {dayLabel(dates[0], { day: "numeric", month: "short" })} – {dayLabel(dates[dates.length - 1], { day: "numeric", month: "short" })}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={week >= weeks - 1} onClick={() => setWeek(w => w + 1)} aria-label="Semana siguiente">›</button>
        </div>
      </div>
      <div className="avail-legend"><span><i className="free" /> Libre</span><span><i className="half" /> Media hora libre</span><span><i className="busy" /> Ocupado</span></div>
      <div className="avail-scroll">
        <table className="avail-grid">
          <thead><tr><th />{dates.map(d => <th key={d} className={d === selected.day ? "sel" : undefined}>{dayLabel(d, { weekday: "short" })}<b>{Number(d.slice(8))}</b></th>)}</tr></thead>
          <tbody>
            {hours.map(m => (
              <tr key={m}>
                <th>{toHHMM(m)}</th>
                {dates.map(d => {
                  const st = state(d, m);
                  const pick = st === "free" ? toHHMM(m) : st === "half" ? ((a.free[d] || []).includes(toHHMM(m)) ? toHHMM(m) : toHHMM(m + 30)) : "";
                  const on = selected.day === d && selected.start === pick && !!pick;
                  return (
                    <td key={d}>
                      {st === "busy" ? <span className="cell busy" aria-label={`${d} ${toHHMM(m)} ocupado`} />
                        : <button type="button" className={`cell ${st}${on ? " on" : ""}`} onClick={() => onPick(d, pick)} aria-label={`${d} ${pick} libre`} />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>Toca una hora libre para elegirla. Se actualiza en vivo con la agenda de la clínica.</p>
    </section>
  );
}

export default function RentalFlow({ days, price, minHours, holdMinutes, availability, gateways = [] }: { days: string[]; price: number; minHours: number; holdMinutes: number; availability?: Availability; gateways?: ("flow" | "mp")[] }) {
  const [day, setDay] = useState(days[0] || "");
  const [gateway, setGateway] = useState<"flow" | "mp">(gateways[0] || "flow");
  const wanted = useRef("");
  const [starts, setStarts] = useState<Start[] | null>(null);
  const [start, setStart] = useState("");
  const [hours, setHours] = useState(minHours);
  const [form, setForm] = useState({ name: "", phone: "", email: "", note: "" });
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!day) return;
    let alive = true;
    setStarts(null); setStart("");
    fetch(`/api/arriendo/horas?d=${day}`, { cache: "no-store" }).then(r => r.json())
      .then(d => {
        if (!alive) return;
        const list: Start[] = d.starts || [];
        setStarts(list);
        // Si eligieron la hora en el calendario, queda marcada (si alcanza para el mínimo de horas).
        if (wanted.current && list.some(x => x.start === wanted.current)) setStart(wanted.current);
        wanted.current = "";
      })
      .catch(() => { if (alive) setStarts([]); });
    return () => { alive = false; };
  }, [day]);

  const max = starts?.find(s => s.start === start)?.maxHours || minHours;
  useEffect(() => { setHours(h => Math.min(Math.max(h, minHours), max)); }, [max, minHours]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const total = hours * price;
  const ready = day && start && form.name && form.phone && form.email;
  const gwLabel = gateway === "flow" ? "Flow" : "Mercado Pago";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const res = await createRental({ date: day, start, hours, gateway: gateways.length ? gateway : undefined, ...form });
      if (res.url) { window.location.href = res.url; return; }
      setError(res.error || "Algo falló. Intenta de nuevo.");
      if (res.error?.includes("ocupar")) { const d = day; setDay(""); setTimeout(() => setDay(d), 0); }
    });
  }

  const pickFromWeek = (d: string, st: string) => {
    if (d === day) { if (starts?.some(x => x.start === st)) setStart(st); }
    else { wanted.current = st; setDay(d); }
    document.getElementById("rt-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
    {availability && <WeekAvailability a={availability} selected={{ day, start }} onPick={pickFromWeek} />}
    <form className="booking-grid" onSubmit={submit} id="rt-steps">
      <div className="panel-box">
        <div className="step">
          <div className="step-title"><span className="n">1</span><h2>Elige el día</h2></div>
          {days.length ? (
            <div className="days-row" role="group" aria-label="Días con horas libres">
              {days.map(d => (
                <button type="button" key={d} className="dayb" aria-pressed={d === day} onClick={() => setDay(d)}>
                  <small>{dayLabel(d, { weekday: "short" })}</small><b>{Number(d.slice(8))}</b><small>{dayLabel(d, { month: "short" })}</small>
                </button>
              ))}
            </div>
          ) : <p className="muted">No hay horas libres próximamente. Escríbenos y vemos alternativas.</p>}
        </div>

        <div className="step">
          <div className="step-title"><span className="n">2</span><h2>Hora de inicio</h2></div>
          {starts === null ? <p className="muted">Buscando horas libres…</p>
            : starts.length === 0 ? <p className="muted">No quedan horas este día. Prueba con otro.</p>
            : (
              <div className="slots" role="group" aria-label="Horas de inicio">
                {starts.map(s => <button type="button" key={s.start} className="slot" aria-pressed={s.start === start} onClick={() => setStart(s.start)}>{s.start}</button>)}
              </div>
            )}
        </div>

        <div className="step">
          <div className="step-title"><span className="n">3</span><h2>¿Cuántas horas?</h2></div>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="rt-hours">Horas seguidas {start && `(hasta ${max} desde las ${start})`}</label>
            <select className="select" id="rt-hours" value={hours} disabled={!start} onChange={e => setHours(Number(e.target.value))}>
              {Array.from({ length: Math.max(1, max - minHours + 1) }, (_, i) => minHours + i).map(h => (
                <option key={h} value={h}>{h} {h === 1 ? "hora" : "horas"}{start ? ` · hasta las ${toHHMM(toMin(start) + h * 60)}` : ""}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="step">
          <div className="step-title"><span className="n">4</span><h2>Tus datos</h2></div>
          <div className="form-grid">
            <div className="field full"><label htmlFor="rt-name">Nombre y apellido</label><input className="input" id="rt-name" autoComplete="name" required value={form.name} onChange={set("name")} /></div>
            <div className="field"><label htmlFor="rt-phone">Teléfono</label><input className="input" id="rt-phone" type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" required value={form.phone} onChange={set("phone")} /></div>
            <div className="field"><label htmlFor="rt-email">Correo</label><input className="input" id="rt-email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} /></div>
            <div className="field full"><label htmlFor="rt-note">Especialidad o comentario (opcional)</label><textarea className="input" id="rt-note" rows={2} value={form.note} onChange={set("note")} placeholder="Ej: endodoncia, traigo mi propio instrumental" /></div>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>
            Usamos tus datos para gestionar el arriendo y enviarte la confirmación. Más detalles en
            la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a>.
          </p>
        </div>
      </div>

      <aside className="panel-box summary" aria-label="Resumen del arriendo">
        <h3>Tu arriendo</h3>
        <dl>
          <div><dt>Día</dt><dd>{day ? dayLabel(day, { weekday: "long", day: "numeric", month: "long" }) : "—"}</dd></div>
          <div><dt>Horario</dt><dd>{start ? `${start} a ${toHHMM(toMin(start) + hours * 60)}` : "—"}</dd></div>
          <div><dt>Valor por hora</dt><dd>{clp(price)}</dd></div>
          <div className="total"><dt>Total a pagar</dt><dd>{clp(total)}</dd></div>
        </dl>
        {gateways.length > 1 && (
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
          {pending ? "Preparando el pago…" : `Pagar ${clp(total)}${gateways.length > 0 ? ` con ${gwLabel}` : ""}`}
        </button>
        <p className="msg err" role="alert" style={{ marginTop: 10 }}>{error}</p>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          Te guardamos el horario por {holdMinutes} minutos mientras pagas{gateways.length > 0 ? ` en ${gwLabel}` : ""}.
        </p>
      </aside>
    </form>
    </>
  );
}
