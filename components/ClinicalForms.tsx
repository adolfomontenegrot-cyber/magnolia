"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { onRutInput } from "@/lib/rut";
import { createRemoteAction, hidePhotoAction, saveConsentAction, saveFormAction, uploadPhotoAction } from "@/app/panel/clinical-actions";
import { ZONES, type ConsentTemplate, type Field, type FormTemplate } from "@/lib/clinical-templates";
import { keepOnError } from "@/lib/keep-form";

const Msg = ({ s }: { s?: { error?: string; ok?: string } }) => <p className={`msg ${s?.error ? "err" : "ok"}`} role="status">{s?.error || s?.ok}</p>;

/* Firma con el dedo o el mouse. Guarda un PNG en un campo oculto. */
export function SignaturePad({ name, label, declaration }: { name: string; label: string; declaration?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [value, setValue] = useState("");
  const drawing = useRef(false);
  useEffect(() => {
    const c = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#1b2a1e";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const clear = () => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setValue(""); };
  return (
    <div className="field">
      <label>{label}</label>
      {declaration && <p style={{ fontSize: 13, margin: "0 0 6px" }}>{declaration}</p>}
      <canvas ref={ref} className="sig-pad" aria-label={label}
        onPointerDown={e => { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); drawing.current = true; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); }}
        onPointerMove={e => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); }}
        onPointerUp={() => { drawing.current = false; setValue(ref.current!.toDataURL("image/png")); }} />
      <input type="hidden" name={name} value={value} />
      <button type="button" className="linkbtn" onClick={clear} style={{ marginTop: 4 }}>Borrar y firmar de nuevo</button>
    </div>
  );
}

/* Mapa interactivo del rostro con foto y zonas a tratar. */
const IMG_BOX = { x: 240, y: 25, w: 340, h: 395 };

export function FaceZones({ name, selected, onToggle, readOnly }: { name?: string; selected: string[]; onToggle?: (id: string) => void; readOnly?: boolean }) {
  const toggle = (id: string) => { if (!readOnly) onToggle?.(id); };
  return (
    <div className={`zones-board${readOnly ? " readonly" : ""}`}>
      {!readOnly && name && selected.map(id => <input key={id} type="hidden" name={name} value={id} />)}
      <svg viewBox="0 0 820 420" className="face-map" role="group" aria-label="Zonas del rostro a tratar">
        <rect x="0" y="0" width="820" height="420" rx="14" fill="#FFFFFF" />
        <image href="/img/clinical/rostro-zonas.jpg" x={IMG_BOX.x} y={IMG_BOX.y} width={IMG_BOX.w} height={IMG_BOX.h} preserveAspectRatio="xMidYMid meet" />
        <text x="24" y="42" className="fm-title">SEÑALE AQUÍ LAS</text>
        <text x="24" y="64" className="fm-title">ZONAS A TRATAR</text>
        {ZONES.map(z => {
          const on = selected.includes(z.id);
          const left = z.side === "left";
          const px = IMG_BOX.x + (z.x / 100) * IMG_BOX.w;
          const py = IMG_BOX.y + (z.y / 100) * IMG_BOX.h;
          const cx = left ? 26 : 794;
          const tx = left ? 42 : 778;
          const lx = left ? 222 : 598;
          return (
            <g key={z.id} className={`fm-item${on ? " on" : ""}`} onClick={() => toggle(z.id)} role={readOnly ? undefined : "checkbox"} aria-checked={readOnly ? undefined : on} tabIndex={readOnly ? undefined : 0} onKeyDown={e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(z.id); } }}>
              <line x1={lx} y1={z.ly} x2={px} y2={py} className="fm-line" />
              <circle cx={px} cy={py} r={on ? 5 : 3.6} className="fm-dot" />
              <rect x={left ? 12 : 598} y={z.ly - 15} width={210} height={30} fill="transparent" />
              <circle cx={cx} cy={z.ly} r={8.5} className="fm-check" />
              {on && <path d={`M${cx - 4} ${z.ly} l2.8 3 l5.2 -5.8`} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
              <text x={tx} y={z.ly + 4} textAnchor={left ? "start" : "end"} className="fm-label">{z.label.toUpperCase()}</text>
            </g>
          );
        })}
      </svg>
      {selected.length > 0 && (
        <div className="zone-pills">
          {ZONES.filter(z => selected.includes(z.id)).map(z => (
            <span key={z.id} className="pill confirmada">{z.label}</span>
          ))}
        </div>
      )}
    </div>
  );
}

type ProductRow = { zona: string; producto: string; cantidad: string; lote: string; obs: string };
const EMPTY: ProductRow = { zona: "", producto: "", cantidad: "", lote: "", obs: "" };
export type LotOption = { lot: string; product: string; unit: string; stock: number; expires: string };
function ProductTable({ name, lots = [] }: { name: string; lots?: LotOption[] }) {
  const [rows, setRows] = useState<ProductRow[]>([{ ...EMPTY }]);
  const set = (i: number, k: keyof ProductRow, v: string) => setRows(rs => rs.map((r, j) => {
    if (j !== i) return r;
    const next = { ...r, [k]: v };
    const hit = k === "lote" ? lots.find(l => l.lot.toLowerCase() === v.trim().toLowerCase()) : undefined;
    if (hit && !r.producto) next.producto = hit.product; // al elegir un lote del inventario, se completa el producto
    return next;
  }));
  return (
    <div className="prod-table">
      <div className="prod-row head"><span>Zona</span><span>Producto</span><span>Cantidad</span><span>Lote</span><span>Observación</span><span /></div>
      {rows.map((r, i) => (
        <div className="prod-row" key={i}>
          <input className="input" list="zone-names" value={r.zona} onChange={e => set(i, "zona", e.target.value)} aria-label="Zona" />
          <input className="input" value={r.producto} onChange={e => set(i, "producto", e.target.value)} aria-label="Producto" />
          <input className="input" value={r.cantidad} onChange={e => set(i, "cantidad", e.target.value)} aria-label="Cantidad" placeholder="ml / U" />
          <input className="input" list="lot-codes" value={r.lote} onChange={e => set(i, "lote", e.target.value)} aria-label="Lote" />
          <input className="input" value={r.obs} onChange={e => set(i, "obs", e.target.value)} aria-label="Observación" />
          <button type="button" className="linkbtn danger" onClick={() => setRows(rs => rs.length > 1 ? rs.filter((_, j) => j !== i) : [{ ...EMPTY }])} aria-label="Quitar fila">×</button>
        </div>
      ))}
      <datalist id="zone-names">{ZONES.map(z => <option key={z.id} value={z.label} />)}</datalist>
      <datalist id="lot-codes">{lots.map(l => <option key={l.lot} value={l.lot}>{`${l.product} · quedan ${l.stock} ${l.unit}${l.expires ? ` · vence ${l.expires.split("-").reverse().join("-")}` : ""}`}</option>)}</datalist>
      {lots.length > 0 && <small className="muted">Si el lote está en el inventario, la cantidad se descuenta sola al guardar.</small>}
      <button type="button" className="linkbtn" onClick={() => setRows(rs => [...rs, { ...EMPTY }])}>+ Agregar fila</button>
      <input type="hidden" name={name} value={JSON.stringify(rows)} />
    </div>
  );
}

function YesNo({ f }: { f: Extract<Field, { type: "yesno" }> }) {
  const [v, setV] = useState("");
  return (
    <div className="yesno">
      <span>{f.label}</span>
      <div className="yn-opts">
        <label><input type="radio" name={f.key} value="no" checked={v === "no"} onChange={() => setV("no")} /> No</label>
        <label><input type="radio" name={f.key} value="si" checked={v === "si"} onChange={() => setV("si")} /> Sí</label>
      </div>
      {v === "si" && <input className="input" name={`${f.key}__detalle`} placeholder={f.detail || "Detalle"} aria-label={`${f.label}: ${f.detail || "detalle"}`} />}
    </div>
  );
}

function PresetTextarea({ name, label, presets }: { name: string; label: string; presets: Record<string, string> }) {
  const [v, setV] = useState("");
  return (
    <div className="field">
      <label htmlFor={`cf-${name}`}>{label}</label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
        {Object.entries(presets).map(([k, text]) => <button type="button" key={k} className="chip" onClick={() => setV(text)}>{k}</button>)}
      </div>
      <textarea className="input" id={`cf-${name}`} name={name} rows={8} value={v} onChange={e => setV(e.target.value)} placeholder="Elige un texto de arriba y ajústalo, o escribe aquí." />
    </div>
  );
}

/** Abre WhatsApp con el texto listo para el paciente. */
export function WhatsAppShare({ phone, text }: { phone: string; text: string }) {
  let d = phone.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  return <a className="btn btn-primary" target="_blank" rel="noopener" href={`https://wa.me/${d.length >= 10 ? d : ""}?text=${encodeURIComponent(text)}`}>Enviar por WhatsApp</a>;
}

function ZonesField({ name }: { name: string }) {
  const [sel, setSel] = useState<string[]>([]);
  return <FaceZones name={name} selected={sel} onToggle={id => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])} />;
}

type Act = (prev: { error?: string; ok?: string }, fd: FormData) => Promise<{ error?: string; ok?: string }>;
export function FormEditor({ patientId, template, bookings, defaultBooking, submit, remote, lots }: { patientId: string; template: FormTemplate; bookings: { id: string; label: string }[]; defaultBooking?: string; submit?: Act; remote?: boolean; lots?: LotOption[] }) {
  const [state, action, pending] = useActionState<{ error?: string; ok?: string }, FormData>(submit || saveFormAction.bind(null, patientId, template.id), {});
  if (remote && state?.ok) return <div className="panel-box"><h2>{state.ok}</h2></div>;
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 20 }}>
      {bookings.length > 0 && (
        <div className="field" style={{ maxWidth: 420 }}><label htmlFor="cf-b">Atención</label>
          <select className="select" id="cf-b" name="bookingId" defaultValue={bookings.some(b => b.id === defaultBooking) ? defaultBooking : bookings[0]?.id}><option value="">Sin cita</option>{bookings.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</select>
        </div>
      )}
      {template.sections.map(sec => (
        <section className="panel-box" key={sec.title} style={{ display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0 }}>{sec.title}</h2>
          {sec.fields.map(f => {
            if (remote && f.type === "signature" && f.who === "profesional") return null;
            if (f.type === "yesno") return <YesNo key={f.key} f={f} />;
            if (f.type === "select") return (
              <div className="field" key={f.key}><label htmlFor={`cf-${f.key}`}>{f.label}</label>
                <select className="select" id={`cf-${f.key}`} name={f.key} defaultValue=""><option value="">Elegir…</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>
              </div>
            );
            if (f.type === "zones") return <div className="field" key={f.key}><label>{f.label}</label><ZonesField name={f.key} /></div>;
            if (f.type === "products") return <div className="field" key={f.key}><label>{f.label}</label><ProductTable name={f.key} lots={lots} /></div>;
            if (f.type === "signature") return <SignaturePad key={f.key} name={f.key} label={f.label} declaration={f.declaration} />;
            if (f.type === "textarea" && f.presets) return <PresetTextarea key={f.key} name={f.key} label={f.label} presets={f.presets} />;
            if (f.type === "textarea") return <div className="field" key={f.key}><label htmlFor={`cf-${f.key}`}>{f.label}</label><textarea className="input" id={`cf-${f.key}`} name={f.key} rows={3} /></div>;
            return <div className="field" key={f.key} style={{ maxWidth: f.type === "text" ? undefined : 260 }}><label htmlFor={`cf-${f.key}`}>{f.label}</label><input className="input" id={`cf-${f.key}`} name={f.key} type={f.type} /></div>;
          })}
        </section>
      ))}
      <div style={{ display: "grid", gap: 8, maxWidth: 420 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : remote ? "Enviar" : `Guardar ${template.name.toLowerCase()}`}</button>
        <Msg s={state} />
        {!remote && <small className="muted">Una vez guardada no se puede editar ni borrar. Si algo cambia, se hace una ficha nueva.</small>}
      </div>
    </form>
  );
}

/** Selector desplegable de tipo de ficha + formulario completo debajo. */
export function NewFormPicker({
  patientId,
  templates,
  bookings,
  defaultBooking,
  defaultType = "",
  lots,
}: {
  patientId: string;
  templates: FormTemplate[];
  bookings: { id: string; label: string }[];
  defaultBooking?: string;
  defaultType?: string;
  lots?: LotOption[];
}) {
  const [tid, setTid] = useState(templates.some(x => x.id === defaultType) ? defaultType : "");
  const tpl = templates.find(x => x.id === tid) || null;
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="field">
        <label htmlFor="cf-tpl-pick" className="cf-kicker">TIPO DE FICHA</label>
        <select
          id="cf-tpl-pick"
          className="select cf-tpl-select"
          value={tid}
          onChange={e => setTid(e.target.value)}
        >
          <option value="">Elegir plantilla…</option>
          {templates.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        {tpl?.description && <small className="muted">{tpl.description}</small>}
      </div>
      {tpl && (
        <FormEditor
          key={tpl.id}
          patientId={patientId}
          template={tpl}
          bookings={bookings}
          defaultBooking={defaultBooking}
          lots={lots}
        />
      )}
    </div>
  );
}

/** Botón "Nueva ficha" que abre un modal con el desplegable de plantillas. */
export function NewFormModal({
  patientId,
  patientName,
  templates,
  bookings,
  defaultBooking,
  lots,
}: {
  patientId: string;
  patientName: string;
  templates: FormTemplate[];
  bookings: { id: string; label: string }[];
  defaultBooking?: string;
  lots?: LotOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>Nueva ficha</button>
      {open && (
        <div
          className="cf-modal-bg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cf-modal-title"
          onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}
          onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}
        >
          <div className="cf-modal">
            <div className="cf-modal-head">
              <div>
                <h2 id="cf-modal-title">Nueva ficha clínica</h2>
                <small className="muted">{patientName}</small>
              </div>
              <button type="button" className="cf-modal-close" onClick={() => setOpen(false)} aria-label="Cerrar">×</button>
            </div>
            <div className="cf-modal-body">
              <NewFormPicker
                patientId={patientId}
                templates={templates}
                bookings={bookings}
                defaultBooking={defaultBooking}
                lots={lots}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* Consentimiento informado */
export function ConsentForm({
  patientId,
  templates,
  signer,
  submit,
  fixedProcedure,
  otpEmail,
  onSendCode,
}: {
  patientId: string;
  templates: ConsentTemplate[];
  signer: { name: string; rut: string };
  submit?: Act;
  fixedProcedure?: string;
  otpEmail?: string;
  onSendCode?: () => Promise<{ error?: string; ok?: string }>;
}) {
  const [state, action, pending] = useActionState<{ error?: string; ok?: string }, FormData>(submit || saveConsentAction.bind(null, patientId), {});
  const remote = !!submit;
  const [tid, setTid] = useState(templates[0].id);
  const [otpSent, setOtpSent] = useState(false);
  const [otpMsg, setOtpMsg] = useState<{ ok?: string; error?: string }>({});
  const [sendingOtp, startOtp] = useTransition();
  const t = templates.find(x => x.id === tid)!;
  if (remote && state?.ok) return <div className="panel-box"><h2>{state.ok}</h2></div>;

  const requestCode = () => {
    if (!onSendCode) return;
    setOtpMsg({});
    startOtp(async () => {
      const r = await onSendCode();
      setOtpMsg(r);
      if (r.ok) setOtpSent(true);
    });
  };

  const useOtp = Boolean(otpEmail && onSendCode);
  return (
    <form onSubmit={keepOnError(action)} style={{ display: "grid", gap: 16 }}>
      <section className="panel-box" style={{ display: "grid", gap: 12 }}>
        <div className="form-grid">
          {remote ? <p className="full" style={{ margin: 0 }}><b>Procedimiento:</b> {fixedProcedure}</p> : (
            <>
              <div className="field"><label htmlFor="cs-t">Tipo</label>
                <select className="select" id="cs-t" name="template" value={tid} onChange={e => setTid(e.target.value)}>{templates.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              </div>
              <div className="field"><label htmlFor="cs-p">Procedimiento</label><input className="input" id="cs-p" name="procedure" required placeholder="Ej: Toxina botulínica, tercio superior" /></div>
            </>
          )}
        </div>
        <div className="consent-body">{t.body}</div>
      </section>
      <section className="panel-box" style={{ display: "grid", gap: 10 }}>
        <h2 style={{ margin: 0 }}>Autorización de registro fotográfico</h2>
        <p style={{ margin: 0, fontSize: 14 }}>Autorizo que me tomen fotos y videos del tratamiento:</p>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" name="photoClinical" defaultChecked /> Para mi ficha clínica y seguimiento (solo las ve el equipo tratante)</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" name="photoMarketing" /> Para publicarlas en redes sociales y en la web de Magnolia Derm</label>
      </section>
      <section className="panel-box" style={{ display: "grid", gap: 12 }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="cs-n">Nombre de quien firma</label><input className="input" id="cs-n" name="signerName" required defaultValue={signer.name} /></div>
          <div className="field"><label htmlFor="cs-r">RUT</label><input className="input" id="cs-r" name="signerRut" onInput={onRutInput} placeholder="12.345.678-9" defaultValue={signer.rut} /></div>
          {useOtp && (
            <div className="field full" style={{ background: "var(--bg)", padding: 14, borderRadius: 6, border: "1px solid var(--line)", display: "grid", gap: 8 }}>
              <label htmlFor="cs-code" style={{ margin: 0 }}>Firma electrónica con código personal (solo tú recibes este código)</label>
              <small className="muted">Pide tu código de 6 dígitos al correo y escríbelo abajo: reemplaza la firma manual.</small>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={sendingOtp} onClick={requestCode}>
                  {sendingOtp ? "Enviando…" : otpSent ? `Reenviar código a ${otpEmail}` : `Enviar código a ${otpEmail}`}
                </button>
                <input
                  className="input"
                  id="cs-code"
                  name="verifyCode"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  placeholder="000000"
                  style={{ width: 140, letterSpacing: ".22em", fontWeight: 700, fontSize: 16, textAlign: "center" }}
                />
              </div>
              {otpMsg.ok && <small className="msg ok">{otpMsg.ok}</small>}
              {otpMsg.error && <small className="msg err">{otpMsg.error}</small>}
            </div>
          )}
        </div>
        {!useOtp && <SignaturePad name="patientSignature" label="Firma del paciente" />}
        {!remote && <SignaturePad name="professionalSignature" label="Firma de la profesional (opcional)" />}
      </section>
      <div style={{ display: "grid", gap: 8, maxWidth: 420 }}>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Firmando…" : useOtp ? "Aceptar y firmar con código" : remote ? "Firmar y enviar" : "Guardar consentimiento firmado"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

/* Fotos: se achican en el teléfono (máx. 2000 px) antes de subir, lo que además les quita la ubicación GPS. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b || file), "image/jpeg", 0.86));
}

export function PhotoUploader({ patientId, today }: { patientId: string; today: string }) {
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [date, setDate] = useState(today);
  const [label, setLabel] = useState("");
  const [, start] = useTransition();
  const upload = async (files: File[]) => {
    if (!files.length) return;
    setMsg("");
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      setBusy(`Subiendo ${i + 1} de ${files.length}…`);
      const fd = new FormData();
      fd.set("photo", new File([await shrink(files[i])], "foto.jpg", { type: "image/jpeg" }));
      fd.set("takenOn", date); fd.set("label", label);
      const r = await uploadPhotoAction(patientId, fd);
      if (r.error) { setMsg(r.error); break; }
      ok++;
    }
    setBusy("");
    if (ok) start(() => setMsg(`${ok} ${ok === 1 ? "foto subida" : "fotos subidas"}.`));
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="form-grid">
        <div className="field"><label htmlFor="ph-d">Fecha</label><input className="input" id="ph-d" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div className="field"><label htmlFor="ph-l">Etiqueta</label>
          <input className="input" id="ph-l" list="ph-labels" value={label} onChange={e => setLabel(e.target.value)} placeholder="Antes, después, control 15 días…" />
          <datalist id="ph-labels"><option value="Antes" /><option value="Después" /><option value="Control 15 días" /><option value="Control 1 mes" /></datalist>
        </div>
      </div>
      <label className="btn btn-primary" style={{ cursor: "pointer" }}>
        {busy || "Tomar o subir fotos"}
        <input type="file" accept="image/*" multiple hidden disabled={!!busy} onChange={e => { const list = Array.from(e.target.files || []); e.target.value = ""; upload(list); }} />
      </label>
      {msg && <p className="msg ok" role="status">{msg}</p>}
    </div>
  );
}

export function PhotoGallery({ photos }: { photos: { id: string; takenOn: string; label: string; uploadedBy: string }[] }) {
  const [pick, setPick] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState("");
  if (!photos.length) return <p className="muted" style={{ margin: 0 }}>Aún no hay fotos.</p>;
  const toggle = (id: string) => setPick(p => p.includes(id) ? p.filter(x => x !== id) : [...p.slice(-1), id]);
  const fmt = (d: string) => d.split("-").reverse().join("-");
  const cmp = pick.map(id => photos.find(p => p.id === id)!).filter(Boolean);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {cmp.length === 2 && (
        <div className="compare">
          {cmp.map(p => (
            <figure key={p.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/fotos-clinicas/${p.id}`} alt={`${p.label || "Foto"} ${fmt(p.takenOn)}`} />
              <figcaption>{p.label || "Foto"} · {fmt(p.takenOn)}</figcaption>
            </figure>
          ))}
          <button className="linkbtn" onClick={() => setPick([])}>Cerrar comparación</button>
        </div>
      )}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Toca dos fotos para compararlas lado a lado.</p>
      <div className="photo-grid">
        {photos.map(p => (
          <figure key={p.id} className={pick.includes(p.id) ? "picked" : undefined}>
            <button type="button" onClick={() => toggle(p.id)} aria-pressed={pick.includes(p.id)} aria-label={`Elegir foto ${p.label} ${fmt(p.takenOn)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/fotos-clinicas/${p.id}`} alt="" loading="lazy" />
            </button>
            <figcaption>
              <b>{p.label || "Foto"}</b> · {fmt(p.takenOn)}
              {ask === p.id ? (
                <span> · <button className="linkbtn danger" disabled={pending} onClick={() => start(() => hidePhotoAction(p.id))}>Sí, quitar</button> <button className="linkbtn" onClick={() => setAsk("")}>No</button></span>
              ) : <span> · <button className="linkbtn" onClick={() => setAsk(p.id)}>Quitar</button></span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/* Enviar al paciente un enlace para llenar o firmar desde su casa (con código de 6 dígitos por WhatsApp o correo y texto editable) */
export function RemoteRequest({ patientId, kind, templates }: { patientId: string; kind: "anamnesis" | "consentimiento"; templates?: ConsentTemplate[] }) {
  const [state, action, pending] = useActionState(createRemoteAction.bind(null, patientId), {});
  const [open, setOpen] = useState(kind === "anamnesis");
  const [tid, setTid] = useState(templates?.[0]?.id || "");
  const [body, setBody] = useState(templates?.[0]?.body || "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (state?.openWa && state?.wa) window.open(state.wa, "_blank");
  }, [state?.openWa, state?.wa]);

  const pickTemplate = (nextId: string) => {
    setTid(nextId);
    const tpl = templates?.find(t => t.id === nextId);
    if (tpl) setBody(tpl.body);
  };

  if (!open) {
    return (
      <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>
        Enviar por WhatsApp o correo (con código)
      </button>
    );
  }

  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <input type="hidden" name="kind" value={kind} />
      {kind === "consentimiento" && templates && (
        <>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="rr-tpl">Plantilla</label>
              <select
                className="select"
                id="rr-tpl"
                name="template"
                value={tid}
                onChange={e => pickTemplate(e.target.value)}
              >
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="rr-proc">Procedimiento</label>
              <input className="input" id="rr-proc" name="procedure" placeholder="Ej: Toxina botulínica, limpieza dental…" required />
            </div>
          </div>
          <div className="field">
            <label htmlFor="rr-body">Contenido del consentimiento (puedes editarlo antes de enviar)</label>
            <textarea
              className="input"
              id="rr-body"
              name="body"
              rows={6}
              value={body}
              onChange={e => setBody(e.target.value)}
              style={{ fontSize: 13, lineHeight: 1.45 }}
            />
          </div>
        </>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button className="btn btn-primary btn-sm" type="submit" name="channel" value="whatsapp" disabled={pending}>
          {pending ? "Generando…" : kind === "anamnesis" ? "Enviar anamnesis por WhatsApp" : "Enviar por WhatsApp"}
        </button>
        <button className="btn btn-ghost btn-sm" type="submit" name="channel" value="email" disabled={pending}>
          Enviar por correo
        </button>
      </div>

      {state?.url && (
        <div style={{ background: "var(--accent-soft)", padding: "10px 12px", borderRadius: 6, fontSize: 13, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <span>Enlace listo (vale 7 días):</span>
            <a href={state.url} target="_blank" rel="noopener">Abrir</a>
            {state.wa && <a href={state.wa} target="_blank" rel="noopener">WhatsApp</a>}
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                navigator.clipboard?.writeText(state.url!);
                setCopied(true);
              }}
            >
              {copied ? "Enlace copiado ✓" : "Copiar enlace"}
            </button>
          </div>
          {kind === "consentimiento" && (
            <span className="muted" style={{ fontSize: 12 }}>
              Al abrir el enlace, el paciente pedirá su código de 6 dígitos directo a su correo personal (solo él lo ve).
            </span>
          )}
          {state.emailNote && <span className={state.emailSent ? "msg ok" : "muted"} style={{ fontSize: 12 }}>{state.emailNote}</span>}
        </div>
      )}
      {state?.error && <small className="msg err">{state.error}</small>}
    </form>
  );
}
