import Link from "next/link";
import Carousel from "@/components/Carousel";
import TreatmentCarousel from "@/components/TreatmentCarousel";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { listProfessionals, listTreatments } from "@/lib/db";
import { photoUrl, summarizeHours } from "@/lib/catalog";
import MapEmbed from "@/components/MapEmbed";
import HeroSlider, { type Slide } from "@/components/HeroSlider";
import { GoogleMapsIcon, WazeIcon } from "@/components/MapIcons";
import { CLINIC_ADDRESS, CLINIC_INSTAGRAM, CLINIC_NAME, CLINIC_SUBTITLE, baseUrl, clinicWhatsapp, mapsUrl, wazeUrl } from "@/lib/clinic";

export const dynamic = "force-dynamic";

const SPACES = [
  {
    n: "01",
    title: "Gabinete de Cosmetología · Sala 1",
    desc: "Sala equipada para evaluación de piel, limpiezas faciales profundas, dermapen, peelings y protocolos personalizados de barrera cutánea.",
  },
  {
    n: "02",
    title: "Sala de Procedimientos · Sala 2",
    desc: "Segunda sala clínica liderada por odontóloga para tratamientos inyectables y armonización orofacial: ácido hialurónico, labios, rinomodelación y toxina botulínica.",
  },
  {
    n: "03",
    title: "Pabellón de Cirugía Menor",
    desc: "Pabellón propio equipado bajo normativa sanitaria chilena para procedimientos estéticos ambulatorios en un entorno boutique privado.",
  },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat = "todos" } = await searchParams;
  const [rawItems, team] = await Promise.all([listTreatments({ onlyActive: true }), listProfessionals({ onlyActive: true })]);
  const items = rawItems.map(({ id, name, cat, price, was, fromPrice, badge, photo }) =>
    ({ id, name, cat, price, was, fromPrice, badge, photo }));

  // Portada: identidad oficial de Magnolia Derm + fotos del equipo y tratamientos que se suban desde el panel.
  const slides: Slide[] = [
    { src: "/brand/hero.png", alt: "Magnolia Derm · Centro de Estética & Bienestar" },
    { src: "/brand/og-preview.png", alt: "Magnolia Derm · Cada piel es un mundo diferente", fit: "contain", caption: "Centro de Estética & Bienestar · Viña del Mar" },
    ...team.filter(p => p.photo).map(p => ({ src: photoUrl(p.photo), alt: p.name, caption: [p.name, p.title].filter(Boolean).join(" · "), fit: "contain" as const })),
    ...items.filter(t => t.photo).slice(0, 6).map(t => ({ src: photoUrl(t.photo), alt: t.name, caption: t.name, fit: "contain" as const })),
  ];
  const wa = clinicWhatsapp("Hola, quiero información sobre un tratamiento en Magnolia Derm.");

  const mainTreatments = items.filter(t => t.cat !== "pabellon" && t.cat !== "dental");
  const pabellonTreatments = items.filter(t => t.cat === "pabellon" || t.cat === "dental");

  // Ficha del centro para Google (aparece en búsquedas locales y mapas).
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "HealthAndBeautyBusiness",
    name: `${CLINIC_NAME} · ${CLINIC_SUBTITLE}`,
    url: baseUrl(),
    image: `${baseUrl()}/brand/og-preview.png`,
    sameAs: [CLINIC_INSTAGRAM],
    address: {
      "@type": "PostalAddress",
      streetAddress: CLINIC_ADDRESS.split(",").slice(0, -1).join(",").trim(),
      addressLocality: "Viña del Mar",
      addressRegion: "Valparaíso",
      addressCountry: "CL",
    },
    ...(process.env.NEXT_PUBLIC_EMAIL ? { email: process.env.NEXT_PUBLIC_EMAIL } : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SiteHeader />
      <main>
        <section className="hero stacked">
          <div className="wrap">
            <div>
              <p className="tag" style={{ marginBottom: 10 }}>{CLINIC_SUBTITLE} · Viña del Mar</p>
              <h1>Cada piel es un <em>mundo diferente</em></h1>
              <p className="lead">Dos salas de procedimientos (cosmetología clínica e inyectables) y pabellón de cirugía menor propio, con atención personalizada.</p>
              <div className="ctas">
                <a className="btn btn-primary" href="#tratamientos">Ver tratamientos</a>
                <Link className="btn btn-ghost" href="/reservar/evaluacion">Agendar evaluación</Link>
              </div>
            </div>
            <HeroSlider slides={slides} />
          </div>
        </section>

        <section className="quick" aria-label="Accesos rápidos">
          <div className="wrap">
            <Link href="/reservar/evaluacion">
              <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.5" d="M4 6.5h16v13H4zM4 10h16M8 4v4M16 4v4" /><circle cx="8.5" cy="13.5" r="1" fill="currentColor" /><circle cx="12" cy="13.5" r="1" fill="currentColor" /><circle cx="15.5" cy="13.5" r="1" fill="currentColor" /><circle cx="8.5" cy="16.5" r="1" fill="currentColor" /><circle cx="12" cy="16.5" r="1" fill="currentColor" /></svg>
              <span>Agenda tu evaluación</span>
            </Link>
            {wa && (
              <a href={wa.href} target="_blank" rel="noopener">
                <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.5" d="M3.5 5h12v8.5h-7L5 16.5v-3H3.5zM15.5 8.5h5V17H19v3l-3.5-3H10v-3.5" /><circle cx="7.5" cy="9.3" r=".8" fill="currentColor" /><circle cx="9.5" cy="9.3" r=".8" fill="currentColor" /><circle cx="11.5" cy="9.3" r=".8" fill="currentColor" /></svg>
                <span>Escribe un WhatsApp</span>
              </a>
            )}
            <Link href="/mi-hora">
              <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.5" d="M4 6.5h16v13H4zM4 10h16M8 4v4M16 4v4M9 14.5l2 2 4-4" /></svg>
              <span>Ya estoy en tratamiento</span>
            </Link>
            <a href="#ubicacion">
              <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.5" d="M12 21s-6.5-7.2-6.5-12a6.5 6.5 0 0 1 13 0C18.5 13.8 12 21 12 21Z" /><circle cx="12" cy="9" r="2.3" fill="currentColor" /></svg>
              <span>Nuestra ubicación</span>
            </a>
          </div>
        </section>

        <section className="catalogue" id="tratamientos">
          <div className="wrap">
            <TreatmentCarousel id="esteticos" title={["Tratamientos", "estéticos"]} initialCat={cat}
              items={mainTreatments.length ? mainTreatments : items} />
            {pabellonTreatments.length > 0 && (
              <TreatmentCarousel id="pabellon" title={["Pabellón y", "procedimientos"]} filters={false}
                items={pabellonTreatments} />
            )}
            <p className="note">Precios referenciales en pesos chilenos. El valor final se confirma en la evaluación según tu caso. El abono se descuenta del total.</p>
          </div>
        </section>

        <section className="spaces" id="espacios" aria-labelledby="espacios-t">
          <div className="wrap">
            <div className="spaces-head">
              <p className="tag">Infraestructura clínica boutique</p>
              <h2 id="espacios-t">Nuestros <em>espacios</em></h2>
              <p>Diseñamos cada rincón de Magnolia Derm para ofrecer precisión clínica, comodidad y privacidad en cada etapa de tu tratamiento.</p>
            </div>
            <div className="spaces-grid">
              {SPACES.map(s => (
                <article key={s.n} className="space-card">
                  <span className="space-num">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {team.length > 0 && (
          <section className="team" id="equipo">
            <div className="wrap">
              <Carousel heading={<>Nuestro <em>equipo</em></>} label="Nuestro equipo"
                toolbar={<p className="muted tc-intro">Conoce a nuestras especialistas y reserva directamente con cada una.</p>}>
                {team.map((p, i) => (
                  <Link key={p.id} className="tc-card" href={`/equipo/${p.id}`} aria-label={`${p.name}, ${p.title}. Ver perfil y reservar`}>
                    <div className={`tc-photo${p.photo ? "" : " tc-empty"}`}>
                      {p.photo
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={photoUrl(p.photo)} alt={p.name} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src="/brand/symbol-accent.svg" alt="" className="tc-symbol" />}
                    </div>
                    <div className="tc-body">
                      <h3 className="tc-name">{p.name}</h3>
                      {p.title && <p className="tc-role">{p.title}</p>}
                      <span className="tc-cta">Ver perfil y reservar →</span>
                    </div>
                  </Link>
                ))}
              </Carousel>
            </div>
          </section>
        )}

        <section className="location" id="ubicacion">
          <div className="wrap">
            <h2>¿Dónde estamos?</h2>
            <p className="loc-address">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
              {CLINIC_ADDRESS}
            </p>
            <MapEmbed address={CLINIC_ADDRESS} />
            <p className="muted" style={{ textAlign: "center", margin: "18px 0 10px" }}>Llega más fácil con estas apps:</p>
            <div className="loc-apps">
              <a className="btn btn-ghost app-btn" href={wazeUrl()} target="_blank" rel="noopener"><WazeIcon /> Waze</a>
              <a className="btn btn-ghost app-btn" href={mapsUrl()} target="_blank" rel="noopener"><GoogleMapsIcon /> Google Maps</a>
            </div>

            <h2 style={{ marginTop: 56 }}>Horarios de atención</h2>
            <div className="loc-hours">
              {team.filter(p => summarizeHours(p.hours).length).map(p => (
                <div key={p.id}>
                  <b>{p.name}</b>
                  {summarizeHours(p.hours).map(l => <span key={l}>{l}</span>)}
                </div>
              ))}
            </div>
            <p className="muted" style={{ textAlign: "center", fontSize: 13 }}>Las horas exactas disponibles las ves al reservar.</p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
