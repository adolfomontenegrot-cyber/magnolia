import Link from "next/link";
import { FormView } from "@/components/ClinicalView";
import PatientPortalLogin from "@/components/PatientPortalLogin";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { STATUS_LABEL } from "@/lib/catalog";
import { currentPatientId } from "@/lib/patient-auth";
import {
  bookingsOfPatient, consentsOfPatient, formsOfPatient, fullName, getPatient, METHODS, notesOfPatient,
  paidForBooking, paymentsOfPatient, photosOfPatient, planActive, plansOfPatient, quoteExpires, quotesOfPatient,
} from "@/lib/records";
import { formTemplate } from "@/lib/templates-store";
import { clp, todayCL } from "@/lib/time";
import { logoutPatientAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi ficha · ALBAR Clínica Dental y Estética", robots: { index: false, follow: false } };

const fmt = (iso: string) => iso ? new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Santiago" }) : "";
const fmtTime = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
const QUOTE_LABEL: Record<string, string> = { borrador: "Guardado", enviado: "Enviado", aceptado: "Aceptado", rechazado: "No aceptado" };

type PortalTab = "citas" | "fichas" | "indicaciones" | "consentimientos" | "fotos" | "pagos";

export default async function MiFichaPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const pid = await currentPatientId();
  const p = pid ? await getPatient(pid) : null;

  if (!p) {
    return (
      <>
        <SiteHeader compact />
        <main className="booking">
          <div className="wrap" style={{ maxWidth: 680 }}>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <span className="tag">Portal del paciente</span>
              <h1 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", margin: "6px 0" }}>Mi ficha clínica</h1>
              <p className="muted" style={{ margin: 0 }}>Consulta tus citas, indicaciones, fichas clínicas, consentimientos, fotos y pagos.</p>
            </div>
            <PatientPortalLogin />
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const sp = await searchParams;
  const valid: PortalTab[] = ["citas", "fichas", "indicaciones", "consentimientos", "fotos", "pagos"];
  const tab: PortalTab = sp.tab && valid.includes(sp.tab as PortalTab) ? (sp.tab as PortalTab) : "citas";
  const today = todayCL();

  const [bookings, forms, notes, consents, photos, plans, allQuotes, allPayments] = await Promise.all([
    bookingsOfPatient(p.id),
    formsOfPatient(p.id),
    notesOfPatient(p.id),
    consentsOfPatient(p.id),
    photosOfPatient(p.id),
    plansOfPatient(p.id),
    quotesOfPatient(p.id),
    paymentsOfPatient(p.id),
  ]);
  const quotes = allQuotes.filter(q => q.status !== "borrador");
  const payments = allPayments.filter(x => !x.voidedAt);
  const paidEntries = await Promise.all(bookings.map(async b => [b.id, await paidForBooking(b.id)] as const));
  const paidMap = Object.fromEntries(paidEntries);
  const tplEntries = await Promise.all(
    [...new Set(forms.map(f => f.type))].map(async t => [t, (await formTemplate(t))?.name || t] as const),
  );
  const tplNames = Object.fromEntries(tplEntries);

  const indications = forms.filter(f => f.type === "receta");
  const clinicalForms = forms.filter(f => f.type !== "receta");
  const upcoming = bookings.filter(b => b.status === "confirmada" && b.date >= today);

  const TABS: [PortalTab, string, number][] = [
    ["citas", "Citas y planes", bookings.length],
    ["fichas", "Fichas y sesiones", clinicalForms.length + notes.length],
    ["indicaciones", "Indicaciones", indications.length],
    ["consentimientos", "Consentimientos", consents.length],
    ["fotos", "Fotos", photos.length],
    ["pagos", "Presupuestos y pagos", quotes.length + payments.length],
  ];

  return (
    <>
      <SiteHeader compact />
      <main className="booking">
        <div className="wrap pt-page" style={{ maxWidth: 1080 }}>
          <section className="pt-hero">
            <div className="pt-hero-info">
              <div className="pt-hero-name">
                <h1>Hola, {fullName(p)}</h1>
                <span className="pt-ficha-tag">Ficha #{p.ficha}</span>
              </div>
              <div className="pt-hero-meta">
                {p.rut && <span>RUT: {p.rut}</span>}
                {p.phone && <span>{p.phone}</span>}
                {p.email && <span>{p.email}</span>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <Link className="btn btn-sm" style={{ background: "#fff", color: "#2b4a2f" }} href="/mi-hora">Agendar otra hora</Link>
              <form action={logoutPatientAction}>
                <button className="btn btn-sm" style={{ background: "rgba(255,255,255,.15)", color: "#fff", border: "1px solid rgba(255,255,255,.28)" }}>
                  Cerrar sesión
                </button>
              </form>
            </div>
          </section>

          <nav className="pt-tabs" aria-label="Secciones de mi ficha">
            {TABS.map(([k, label, n]) => (
              <Link key={k} href={`/mi-ficha?tab=${k}`} className="pt-tab" aria-current={tab === k ? "page" : undefined} scroll={false}>
                {label}{n > 0 ? <small>{n}</small> : null}
              </Link>
            ))}
          </nav>

          {tab === "citas" && (
            <div className="pt-two-col">
              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Próximas citas ({upcoming.length})</h2>
                {upcoming.length === 0 && <p className="muted" style={{ margin: 0 }}>No tienes citas agendadas próximamente.</p>}
                <div className="rows">
                  {upcoming.map(b => (
                    <div key={b.id}>
                      <span>
                        <b>{fmt(b.date)} · {b.start}</b> — {b.treatmentName}
                        <span className="sub" style={{ display: "block" }}>{b.professionalName || "ALBAR"}</span>
                      </span>
                      <span className={`pill ${b.status}`}>{STATUS_LABEL[b.status]}</span>
                    </div>
                  ))}
                </div>

                <h2 style={{ margin: "14px 0 0" }}>Historial de atenciones</h2>
                {bookings.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin atenciones registradas todavía.</p>}
                <div className="rows">
                  {bookings.map(b => {
                    const paid = paidMap[b.id] ?? 0;
                    return (
                      <div key={b.id}>
                        <span>
                          <b>{fmt(b.date)} {b.start}</b> · {b.treatmentName}
                          <span className="sub" style={{ display: "block" }}>
                            {b.professionalName ? `${b.professionalName} · ` : ""}
                            {paid >= b.price && b.price > 0 ? "Pagado" : clp(b.price)}
                          </span>
                        </span>
                        <span className={`pill ${b.status}`}>{STATUS_LABEL[b.status]}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Mis planes de sesiones</h2>
                {plans.length === 0 && <p className="muted" style={{ margin: 0 }}>No tienes planes de sesiones activos.</p>}
                <div className="rows">
                  {plans.map(pl => {
                    const act = planActive(pl, today);
                    return (
                      <div key={pl.id}>
                        <span>
                          <b>{pl.name}</b> · {pl.used} de {pl.sessions} sesiones realizadas
                          <span className="sub" style={{ display: "block" }}>Vigente del {fmt(pl.startDate)} al {fmt(pl.endDate)}</span>
                        </span>
                        <span className={`pill ${act ? "confirmada" : "atendida"}`}>{act ? "Activo" : "Finalizado"}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {tab === "fichas" && (
            <div style={{ display: "grid", gap: 18 }}>
              <section className="panel-box" style={{ display: "grid", gap: 14 }}>
                <h2 style={{ margin: 0 }}>Fichas clínicas ({clinicalForms.length})</h2>
                {clinicalForms.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay fichas clínicas registradas.</p>}
                {clinicalForms.map(f => (
                  <details key={f.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                      {f.template?.name || tplNames[f.type] || f.type} · <span className="muted" style={{ fontWeight: 400 }}>{fmtTime(f.createdAt)} · {f.professionalName}</span>
                    </summary>
                    <div style={{ marginTop: 14 }}>
                      <FormView form={f} />
                    </div>
                  </details>
                ))}
              </section>

              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Registro de sesiones ({notes.length})</h2>
                {notes.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay sesiones registradas.</p>}
                {notes.map((n, idx) => (
                  <article className="note" key={n.id}>
                    <header><b>Sesión {notes.length - idx}</b> · {n.professionalName} · {fmtTime(n.createdAt)}</header>
                    {n.text}
                  </article>
                ))}
              </section>
            </div>
          )}

          {tab === "indicaciones" && (
            <section className="panel-box" style={{ display: "grid", gap: 14 }}>
              <h2 style={{ margin: 0 }}>Indicaciones y recetas ({indications.length})</h2>
              {indications.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no tienes indicaciones o recetas emitidas.</p>}
              {indications.map(f => (
                <div key={f.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 16 }}>
                  <div style={{ marginBottom: 10 }}>
                    <b>{f.template?.name || tplNames[f.type] || "Indicaciones"}</b>
                    <span className="muted" style={{ display: "block", fontSize: 13 }}>{fmtTime(f.createdAt)} · {f.professionalName}</span>
                  </div>
                  <FormView form={f} />
                </div>
              ))}
            </section>
          )}

          {tab === "consentimientos" && (
            <section className="panel-box" style={{ display: "grid", gap: 14 }}>
              <h2 style={{ margin: 0 }}>Consentimientos firmados ({consents.length})</h2>
              {consents.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no tienes consentimientos firmados.</p>}
              {consents.map(c => (
                <details key={c.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                    {c.procedure} {c.documentCode && <span className="muted" style={{ fontWeight: 500, fontSize: 12 }}>({c.documentCode})</span>} · <span className="muted" style={{ fontWeight: 400 }}>{fmtTime(c.signedAt || c.createdAt)} · {c.professionalName}</span>
                  </summary>
                  <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
                    <div className="consent-body">{c.body}</div>
                    <p style={{ margin: 0, fontSize: 13 }}>
                      <b>Autorización de fotos clínicas:</b> {c.photoClinical ? "Sí" : "No"} · <b>Publicación educativa/redes:</b> {c.photoMarketing ? "Sí" : "No"}
                    </p>
                    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                      <a className="btn btn-ghost btn-sm" href={c.pdfUrl || `/api/consentimientos/${c.id}/pdf`}>Descargar PDF firmado</a>
                      {c.patientSignature ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="sig-img" src={c.patientSignature} alt="Firma del paciente" />
                      ) : (
                        <small className="muted">✓ Firmado electrónicamente con código personal de 6 dígitos enviado a tu correo.</small>
                      )}
                    </div>
                  </div>
                </details>
              ))}
            </section>
          )}

          {tab === "fotos" && (
            <section className="panel-box" style={{ display: "grid", gap: 14 }}>
              <h2 style={{ margin: 0 }}>Registro fotográfico ({photos.length})</h2>
              {photos.length === 0 && <p className="muted" style={{ margin: 0 }}>Aún no hay fotos clínicas asociadas a tu ficha.</p>}
              <div className="photo-grid">
                {photos.map(ph => (
                  <figure key={ph.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/fotos-clinicas/${ph.id}`} alt={ph.label || "Foto clínica"} style={{ borderRadius: "var(--radius)" }} />
                    <figcaption className="muted" style={{ marginTop: 4 }}>{fmt(ph.takenOn)}{ph.label ? ` · ${ph.label}` : ""}</figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {tab === "pagos" && (
            <div className="pt-two-col">
              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Mis presupuestos ({quotes.length})</h2>
                {quotes.length === 0 && <p className="muted" style={{ margin: 0 }}>No tienes presupuestos emitidos.</p>}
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

              <section className="panel-box" style={{ display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0 }}>Pagos realizados ({payments.length})</h2>
                {payments.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin pagos registrados.</p>}
                <div className="rows">
                  {payments.map(x => (
                    <div key={x.id}>
                      <span>
                        <b>{clp(x.amount)}</b> · {x.concept}
                        <span className="sub" style={{ display: "block" }}>{fmt(x.date)} · {METHODS[x.method] || x.method} · comp. {x.receipt}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
