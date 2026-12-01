import Link from "next/link";
import { notFound } from "next/navigation";
import { NewFormModal, PhotoGallery, PhotoUploader, RemoteRequest } from "@/components/ClinicalForms";
import { NoteForm, PatientForm, QuickLinkButton, QuickNote, PaymentForm, PlanForm, PlanSessionControls, VoidPaymentButton } from "@/components/PanelRecords";
import { requireStaff } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/catalog";
import { clinicalAlerts } from "@/lib/clinical";
import { listLots } from "@/lib/inventory";
import { consentTemplates, formTemplate, formTemplates } from "@/lib/templates-store";
import { listProfessionals, listTreatments } from "@/lib/db";
import {
  accessLog, bookingsOfPatient, consentsOfPatient, formsOfPatient, photosOfPatient, countNotes, fullName, getPatient, logClinicalAccess, METHODS, notesOfPatient, paidForBooking,
  paymentsOfPatient, pendingRemoteRequests, planActive, planNameForBooking, plansOfPatient, quoteExpires, quotesOfPatient,
} from "@/lib/records";
import { addDays, clp, todayCL } from "@/lib/time";

const fmt = (iso: string) => iso ? new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Santiago" }) : "";
const fmtLong = (iso: string) => iso ? new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Santiago" }) : "";
const fmtTime = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
const QUOTE_LABEL: Record<string, string> = { borrador: "Guardado", enviado: "Enviado", aceptado: "Aceptado", rechazado: "No aceptado" };

function ageText(birthdate: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return "";
  const [by, bm, bd] = birthdate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let y = ty - by, m = tm - bm;
  if (td < bd) m--;
  if (m < 0) { y--; m += 12; }
  if (y < 0 || y > 130) return "";
  return m > 0 ? `${y} años, ${m} ${m === 1 ? "mes" : "meses"}` : `${y} años`;
}

type TabId = "perfil" | "anamnesis" | "ficha" | "citas" | "presupuesto" | "indicaciones" | "consentimiento" | "pagar";

function resolveTab(raw: string | undefined, clinician: boolean): TabId {
  if (raw === "fichas" || raw === "fotos" || raw === "notas") return "ficha";
  if (raw === "consentimientos") return "consentimiento";
  const valid: TabId[] = ["perfil", "anamnesis", "ficha", "citas", "presupuesto", "indicaciones", "consentimiento", "pagar"];
  if (raw && valid.includes(raw as TabId)) return raw as TabId;
  return clinician ? "ficha" : "perfil";
}

export default async function FichaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; cita?: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const p = await getPatient(id);
  if (!p) notFound();
  const today = todayCL();
  const clinician = user.kind === "pro";
  const [
    allPros, bookings, payments, plans, quotes, notes, allForms, allConsents, allPhotos, remote,
    rawLots, allFormTemplates, allConsentTemplates, allTreatments, notesCount,
  ] = await Promise.all([
    listProfessionals(),
    bookingsOfPatient(p.id),
    paymentsOfPatient(p.id),
    plansOfPatient(p.id),
    quotesOfPatient(p.id),
    clinician ? notesOfPatient(p.id) : Promise.resolve([]),
    formsOfPatient(p.id),
    consentsOfPatient(p.id),
    photosOfPatient(p.id),
    clinician ? pendingRemoteRequests(p.id) : Promise.resolve([]),
    clinician ? listLots({ withStock: true }) : Promise.resolve([]),
    clinician ? formTemplates() : Promise.resolve([]),
    clinician ? consentTemplates() : Promise.resolve([]),
    listTreatments(),
    clinician ? Promise.resolve(0) : countNotes(p.id),
  ]);
  const pros = allPros.map(x => ({ id: x.id, name: x.name }));
  const proName = (pid: string) => pros.find(x => x.id === pid)?.name || "";
  const forms = clinician ? allForms : [], consents = clinician ? allConsents : [], photos = clinician ? allPhotos : [];
  const formsCount = allForms.length, consentsCount = allConsents.length, photosCount = allPhotos.length;
  const alerts = clinician ? await clinicalAlerts(forms) : [];
  const tab = resolveTab(sp.tab, clinician);

  if (clinician && (tab === "ficha" || tab === "anamnesis" || tab === "indicaciones" || tab === "consentimiento")) {
    await logClinicalAccess(user, p.id, `ver ${tab}`);
  }

  const paidEntries = await Promise.all(bookings.map(async b => [b.id, await paidForBooking(b.id)] as const));
  const paidMap = Object.fromEntries(paidEntries);
  const tplNames = Object.fromEntries(
    await Promise.all([...new Set(forms.map(f => f.type))].map(async t => [t, (await formTemplate(t))?.name || t] as const)),
  );

  const paidTotal = payments.filter(x => !x.voidedAt).reduce((s, x) => s + x.amount, 0);
  const attended = bookings.filter(b => b.status === "confirmada" || b.status === "atendida");
  const countScheduled = bookings.filter(b => b.status === "confirmada").length;
  const countAttended = bookings.filter(b => b.status === "atendida").length;
  const countExpired = bookings.filter(b => b.status === "expirada").length;
  const countCancelled = bookings.filter(b => b.status === "cancelada").length;
  const lastVisit = bookings.find(b => b.status === "atendida");
  const cita = sp.cita ? bookings.find(b => b.id === sp.cita) || null : null;
  const citaPlan = cita ? await planNameForBooking(cita.id) : null;
  const repeatHref = (b: { treatmentId: string; professionalId: string; date: string }) =>
    `/panel?d=${addDays(b.date > today ? b.date : today, 14)}&paciente=${p.id}&t=${b.treatmentId}${b.professionalId && !clinician ? `&p=${b.professionalId}` : ""}`;

  const anamnesisForms = forms.filter(f => f.type === "anamnesis");
  const indicationForms = forms.filter(f => f.type === "receta");
  const clinicalForms = forms.filter(f => f.type !== "anamnesis" && f.type !== "receta");
  const age = ageText(p.birthdate, today);

  const TABS: [TabId, string, number?][] = [
    ["perfil", "Perfil"],
    ["anamnesis", "Anamnesis", clinician ? anamnesisForms.length : undefined],
    ["ficha", "Ficha", clinician ? clinicalForms.length + notes.length : undefined],
    ["citas", "Historial de citas", bookings.length],
    ["presupuesto", "Presupuesto", quotes.length],
    ["indicaciones", "Indicaciones", clinician ? indicationForms.length : undefined],
    ["consentimiento", "Consentimiento", clinician ? consents.length : undefined],
    ["pagar", "Pagar"],
  ];

  const lots = rawLots.map(l => ({ lot: l.lot, product: l.productName, unit: l.unit, stock: l.stock, expires: l.expires }));
  const bookingOpts = attended.slice(0, 15).map(b => ({ id: b.id, label: `${b.date.split("-").reverse().join("-")} ${b.start} · ${b.treatmentName}` }));

  return (
    <div className="pt-page">
      {/* Acciones rápidas del paciente */}
      <div className="pt-top" style={{ justifyContent: "flex-end" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <QuickLinkButton patientId={p.id} />
          <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/imprimir`} target="_blank">Ficha en PDF</Link>
        </div>
      </div>

      {/* Banner verde bosque ALBAR del paciente */}
      <section className="pt-hero">
        <div className="pt-hero-info">
          <div className="pt-hero-name">
            <h1>{fullName(p)}</h1>
            <span className="pt-ficha-tag">Ficha #{p.ficha}</span>
          </div>
          <div className="pt-hero-meta">
            {p.rut && <span>RUT: {p.rut}</span>}
            {age && <span>{age}</span>}
            {p.phone && <span>{p.phone}</span>}
            {p.email && <span>{p.email}</span>}
          </div>
          <div className="pt-hero-dates">
            <span>Paciente desde el {fmtLong(p.createdAt)}</span>
            <span>Última visita: {lastVisit ? fmtLong(lastVisit.date) : "Sin visitas registradas"}</span>
          </div>
        </div>

        <div className="pt-hero-stats">
          <div><strong>{countScheduled}</strong><span>Agendadas</span></div>
          <div><strong>{countAttended}</strong><span>Atendidas</span></div>
          <div><strong>{countExpired}</strong><span>Pago descartado</span></div>
          <div><strong>{countCancelled}</strong><span>Canceladas</span></div>
          <div><strong>{clp(paidTotal)}</strong><span>Pagado</span></div>
        </div>
      </section>

      {/* Alertas clínicas y atención en curso */}
      {alerts.length > 0 && (
        <div className="alerts" role="alert" style={{ marginBottom: 0 }}>
          <b>Alertas de salud</b>
          {alerts.map((a, i) => <div key={i}>• <strong>{a.label}</strong>{a.detail ? `: ${a.detail}` : ""}</div>)}
        </div>
      )}
      {clinician && !allForms.some(f => f.type === "anamnesis") && tab !== "anamnesis" && (
        <p className="mock-banner" style={{ margin: 0 }}>
          Este paciente aún no tiene anamnesis. <Link href={`?tab=anamnesis`}>Completarla o enviarla</Link>
        </p>
      )}
      {cita && (
        <section className="panel-box attend" style={{ display: "grid", gap: 10 }}>
          <div>
            <b>Atención registrada: {cita.treatmentName}</b> ({fmt(cita.date)} {cita.start}{cita.professionalName ? ` · ${cita.professionalName}` : ""})
            {citaPlan && <span className="sub" style={{ display: "block" }}>Se descontó 1 sesión del plan «{citaPlan}».</span>}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {clinician && <Link className="btn btn-primary btn-sm" href={`/panel/pacientes/${p.id}/ficha/nueva?tipo=evolucion&cita=${cita.id}`}>Registro de evolución</Link>}
            {clinician && <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/ficha/nueva?tipo=receta&cita=${cita.id}`}>Indicaciones</Link>}
            <Link className="btn btn-ghost btn-sm" href={`?tab=pagar&cita=${cita.id}`}>Registrar cobro</Link>
            <Link className="btn btn-ghost btn-sm" href={repeatHref(cita)}>Agendar control</Link>
          </div>
        </section>
      )}

      {/* Pestañas en píldoras */}
      <nav className="pt-tabs" aria-label="Secciones de la ficha">
        {TABS.map(([k, label, n]) => (
          <Link
            key={k}
            href={`?tab=${k}${sp.cita ? `&cita=${sp.cita}` : ""}`}
            className="pt-tab"
            aria-current={tab === k ? "page" : undefined}
            scroll={false}
          >
            {label}{n !== undefined && n > 0 ? <small>{n}</small> : null}
          </Link>
        ))}
      </nav>

      {/* Contenido de la pestaña activa */}
      {tab === "perfil" && (
        <div className="pt-two-col">
          <section className="panel-box">
            <h2>Información personal y contacto</h2>
            <PatientForm patient={p} />
          </section>
          <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
            <section className="panel-box">
              <h2>Notas rápidas</h2>
              <QuickNote id={p.id} text={p.quickNote} />
            </section>
            {!clinician && (
              <section className="panel-box">
                <h2>Resumen clínico</h2>
                <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
                  {formsCount} fichas, {consentsCount} consentimientos, {photosCount} fotos y {notesCount} notas clínicas. Solo los profesionales con su clave pueden verlas.
                </p>
                <AccessLog patientId={p.id} />
              </section>
            )}
          </div>
        </div>
      )}

      {tab === "anamnesis" && (
        clinician ? (
          <div className="pt-two-col">
            <section className="panel-box" style={{ display: "grid", gap: 14, alignContent: "start" }}>
              <h2>Anamnesis</h2>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                Antecedentes médicos, alergias y medicamentos. Puedes llenarla aquí o enviar el enlace para que la complete desde su casa.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Link className="btn btn-primary btn-sm" href={`/panel/pacientes/${p.id}/ficha/nueva?tipo=anamnesis${cita ? `&cita=${cita.id}` : ""}`}>
                  {anamnesisForms.length ? "Actualizar anamnesis" : "Completar anamnesis"}
                </Link>
                <RemoteRequest patientId={p.id} kind="anamnesis" />
              </div>
              {remote.filter(r => r.kind === "anamnesis").map(r => (
                <small key={r.token} className="muted">Anamnesis enviada el {fmtTime(r.createdAt)}, esperando respuesta.</small>
              ))}
            </section>

            <section className="panel-box" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <h2>Historial de anamnesis</h2>
              {anamnesisForms.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay anamnesis registradas para este paciente.</p>}
              <div className="rows">
                {anamnesisForms.map(f => (
                  <div key={f.id}>
                    <span>
                      <Link href={`/panel/pacientes/${p.id}/ficha/${f.id}`}><b>{f.template?.name || tplNames[f.type] || "Anamnesis"}</b></Link>
                      <span className="sub" style={{ display: "block" }}>{fmtTime(f.createdAt)} · {f.professionalName}</span>
                    </span>
                    <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/ficha/${f.id}`}>Abrir</Link>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="panel-box">
            <h2>Anamnesis</h2>
            <p className="muted" style={{ margin: 0 }}>Solo los profesionales con su propia clave pueden ver o completar la anamnesis.</p>
          </section>
        )
      )}

      {tab === "ficha" && (
        clinician ? (
          <div className="pt-two-col">
            <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0 }}>Agregar sesión</h2>
                  <NewFormModal
                    patientId={p.id}
                    patientName={`${fullName(p)}${p.rut ? ` · ${p.rut}` : ""}`}
                    templates={allFormTemplates}
                    defaultBooking={cita?.id}
                    lots={lots}
                    bookings={bookingOpts}
                  />
                </div>
                <NoteForm
                  patientId={p.id}
                  bookings={attended.slice(0, 20).map(b => ({ id: b.id, label: `${fmt(b.date)} ${b.start} · ${b.treatmentName}` }))}
                  nextSession={notes.length + 1}
                  todayLabel={fmt(today)}
                  professionalName={user.name}
                />
              </section>

              <section className="panel-box" style={{ display: "grid", gap: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0 }}>Fotos clínicas</h2>
                  <span className={`pill ${consents[0]?.photoMarketing ? "confirmada" : "cancelada"}`}>
                    {consents[0] ? (consents[0].photoMarketing ? "Autorizó publicar" : "Solo uso clínico") : "Sin consentimiento"}
                  </span>
                </div>
                <PhotoUploader patientId={p.id} today={today} />
                <PhotoGallery photos={photos.map(x => ({ id: x.id, takenOn: x.takenOn, label: x.label, uploadedBy: x.uploadedBy }))} />
              </section>
            </div>

            <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Fichas registradas ({clinicalForms.length})</h2>
                {clinicalForms.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay fichas clínicas. Usa el botón “Nueva ficha” para crear un plan de tratamiento, evaluación o evolución.</p>}
                <div className="rows">
                  {clinicalForms.map(f => (
                    <div key={f.id}>
                      <span>
                        <Link href={`/panel/pacientes/${p.id}/ficha/${f.id}`}><b>{f.template?.name || tplNames[f.type] || f.type}</b></Link>
                        <span className="sub" style={{ display: "block" }}>{fmtTime(f.createdAt)} · {f.professionalName}</span>
                      </span>
                      <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/ficha/${f.id}`}>Ver</Link>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Notas de evolución ({notes.length})</h2>
                {notes.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay notas registradas.</p>}
                {notes.map((n, idx) => {
                  const b = bookings.find(x => x.id === n.bookingId);
                  return (
                    <article className="note" key={n.id}>
                      <header>
                        <b>Sesión {notes.length - idx}</b> · {n.professionalName} · {fmtTime(n.createdAt)}
                        {b && ` · ${b.treatmentName}`}
                      </header>
                      {n.text}
                    </article>
                  );
                })}
              </section>
            </div>
          </div>
        ) : (
          <section className="panel-box">
            <h2>Ficha clínica</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              {formsCount} fichas, {consentsCount} consentimientos, {photosCount} fotos y {notesCount} notas. Solo los profesionales que entran con su propia clave pueden verlas.
            </p>
            <AccessLog patientId={p.id} />
          </section>
        )
      )}

      {tab === "citas" && (
        <section className="panel-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Historial de citas</h2>
            <Link className="btn btn-primary btn-sm" href={`/panel?paciente=${p.id}`}>Agendar nueva cita</Link>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 720 }}>
              <thead>
                <tr><th>N°</th><th>Fecha</th><th>Inicio</th><th>Fin</th><th>Profesional</th><th>Servicio</th><th>Estado</th><th>Pago</th><th style={{ textAlign: "right" }}>Opciones</th></tr>
              </thead>
              <tbody>
                {bookings.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 24 }}>Sin citas registradas.</td></tr>}
                {bookings.map((b, idx) => {
                  const paid = paidMap[b.id] ?? 0;
                  return (
                    <tr key={b.id}>
                      <td className="muted">{bookings.length - idx}</td>
                      <td>{fmt(b.date)}</td>
                      <td>{b.start}</td>
                      <td>{b.end}</td>
                      <td>{b.professionalName || "—"}</td>
                      <td className="name">{b.treatmentName}</td>
                      <td><span className={`pill ${b.status}`}>{STATUS_LABEL[b.status]}</span></td>
                      <td>{paid >= b.price && b.price > 0 ? "Pagado" : paid > 0 ? `Abono ${clp(paid)}` : clp(b.price)}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <Link className="btn btn-ghost btn-sm" href={repeatHref(b)}>Repetir</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "presupuesto" && (
        <section className="panel-box" style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Presupuestos</h2>
            <Link className="btn btn-primary btn-sm" href={`/panel/presupuestos?paciente=${p.id}`}>Nuevo presupuesto</Link>
          </div>
          {quotes.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay presupuestos emitidos para este paciente.</p>}
          <div className="rows">
            {quotes.map(q => (
              <div key={q.id}>
                <span>
                  <b>Presupuesto N° {q.number}</b> · {clp(q.total)}
                  <span className="sub" style={{ display: "block" }}>{fmt(q.date)} · vence {fmt(quoteExpires(q))}</span>
                </span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className={`pill ${q.status === "aceptado" ? "confirmada" : q.status === "rechazado" ? "cancelada" : "atendida"}`}>{QUOTE_LABEL[q.status]}</span>
                  <a className="btn btn-ghost btn-sm" href={`/presupuesto/${q.token}`} target="_blank">Ver</a>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "indicaciones" && (
        clinician ? (
          <div className="pt-two-col">
            <section className="panel-box" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <h2>Emitir indicaciones / receta</h2>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                Genera indicaciones post tratamiento o receta con firma, lista para imprimir o enviar por WhatsApp.
              </p>
              <Link className="btn btn-primary btn-sm" style={{ justifySelf: "start" }} href={`/panel/pacientes/${p.id}/ficha/nueva?tipo=receta${cita ? `&cita=${cita.id}` : ""}`}>
                Emitir indicaciones
              </Link>
            </section>
            <section className="panel-box" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <h2>Historial de envíos</h2>
              {indicationForms.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no se han emitido indicaciones a este paciente.</p>}
              <div className="rows">
                {indicationForms.map(f => (
                  <div key={f.id}>
                    <span>
                      <Link href={`/panel/pacientes/${p.id}/ficha/${f.id}`}><b>{f.template?.name || tplNames[f.type] || "Indicaciones"}</b></Link>
                      <span className="sub" style={{ display: "block" }}>{fmtTime(f.createdAt)} · {f.professionalName}</span>
                    </span>
                    <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/ficha/${f.id}`}>Ver</Link>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="panel-box">
            <h2>Indicaciones</h2>
            <p className="muted" style={{ margin: 0 }}>Solo los profesionales con su propia clave pueden emitir o ver indicaciones clínicas.</p>
          </section>
        )
      )}

      {tab === "consentimiento" && (
        clinician ? (
          <div className="pt-two-col">
            <section className="panel-box" style={{ display: "grid", gap: 14, alignContent: "start" }}>
              <h2>Consentimiento informado</h2>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                El paciente puede firmar en la clínica con el dedo o recibir el enlace para firmarlo desde su celular.
              </p>
              <Link className="btn btn-primary btn-sm" style={{ justifySelf: "start" }} href={`/panel/pacientes/${p.id}/consentimiento/nuevo`}>Firmar aquí</Link>
              <RemoteRequest patientId={p.id} kind="consentimiento" templates={allConsentTemplates} />
              {remote.filter(r => r.kind === "consentimiento").map(r => (
                <small key={r.token} className="muted">Consentimiento de {r.procedure} enviado el {fmtTime(r.createdAt)}, esperando firma.</small>
              ))}
            </section>
            <section className="panel-box" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <h2>Historial de consentimientos</h2>
              {consents.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay consentimientos registrados para este paciente.</p>}
              <div className="rows">
                {consents.map(c => (
                  <div key={c.id}>
                    <span>
                      <Link href={`/panel/pacientes/${p.id}/consentimiento/${c.id}`}><b>{c.procedure}</b></Link>
                      {c.documentCode && <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>{c.documentCode}</span>}
                      <span className="sub" style={{ display: "block" }}>{fmtTime(c.signedAt || c.createdAt)} · {c.professionalName} · fotos para publicar: {c.photoMarketing ? "sí" : "no"}</span>
                    </span>
                    <span style={{ display: "flex", gap: 6 }}>
                      <a className="btn btn-ghost btn-sm" href={c.pdfUrl || `/api/consentimientos/${c.id}/pdf`}>PDF</a>
                      <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}/consentimiento/${c.id}`}>Ver</Link>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="panel-box">
            <h2>Consentimiento informado</h2>
            <p className="muted" style={{ margin: 0 }}>Solo los profesionales con su propia clave pueden ver o gestionar consentimientos.</p>
          </section>
        )
      )}

      {tab === "pagar" && (
        <div className="pt-two-col">
          <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
            <section className="panel-box" id="pagar">
              <h2>Registrar pago</h2>
              <PaymentForm patientId={p.id} pros={pros} today={today} defaultBookingId={cita?.id}
                bookings={attended.slice(0, 15).map(b => ({ id: b.id, label: `${fmt(b.date)} · ${b.treatmentName} · ${clp(b.price)}`, concept: b.treatmentName, due: Math.max(0, b.price - (paidMap[b.id] ?? 0)), professionalId: b.professionalId }))}
                plans={plans.filter(x => planActive(x, today)).map(x => ({ id: x.id, label: x.name }))} />
            </section>

            <section className="panel-box">
              <h2>Planes de sesiones</h2>
              <div className="rows" style={{ marginBottom: 16 }}>
                {plans.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin planes activos.</p>}
                {plans.map(pl => {
                  const act = planActive(pl, today);
                  return (
                    <div key={pl.id}>
                      <span><b>{pl.name}</b> · {pl.used}/{pl.sessions} usadas
                        <span className="sub" style={{ display: "block" }}>{fmt(pl.startDate)} al {fmt(pl.endDate)} · {clp(pl.price)}{!act && (pl.closedAt ? " · cerrado" : pl.used >= pl.sessions ? " · completo" : " · vencido")}</span></span>
                      <PlanSessionControls planId={pl.id} pros={pros} canUse={act} canUndo={pl.used > 0 && !pl.closedAt} today={today} />
                    </div>
                  );
                })}
              </div>
              <details>
                <summary className="btn btn-ghost btn-sm">Nuevo plan</summary>
                <div style={{ marginTop: 12 }}>
                  <PlanForm patientId={p.id} treatments={allTreatments.map(t => ({ id: t.id, name: t.name, price: t.price }))} pros={pros} today={today} />
                </div>
              </details>
            </section>
          </div>

          <section className="panel-box" style={{ alignContent: "start" }}>
            <h2>Historial de pagos ({clp(paidTotal)})</h2>
            {payments.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin pagos registrados.</p>}
            <div className="rows">
              {payments.map(x => (
                <div key={x.id} className={x.voidedAt ? "voided" : undefined}>
                  <span><b>{clp(x.amount)}</b> · {x.concept}
                    <span className="sub" style={{ display: "block" }}>{fmt(x.date)} · {METHODS[x.method] || x.method} · comp. {x.receipt}{x.professionalId && ` · ${proName(x.professionalId)}`} · {x.createdBy}{x.voidedAt && ` · anulado por ${x.voidedBy}`}</span></span>
                  {!x.voidedAt && user.kind === "admin" && <VoidPaymentButton id={x.id} patientId={p.id} />}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

async function AccessLog({ patientId }: { patientId: string }) {
  const log = await accessLog(patientId, 15);
  if (!log.length) return null;
  return (
    <details>
      <summary className="muted" style={{ fontSize: 13, cursor: "pointer" }}>Registro de accesos ({log.length})</summary>
      <div className="rows" style={{ marginTop: 8 }}>
        {log.map((x, i) => (
          <div key={i}>
            <span><b>{x.userName}</b> · {x.action}</span>
            <span className="sub">{fmtTime(x.at)}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
