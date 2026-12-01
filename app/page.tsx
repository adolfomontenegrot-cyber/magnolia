import Link from "next/link";
import Carousel from "@/components/Carousel";
import TreatmentCarousel from "@/components/TreatmentCarousel";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { listProfessionals, listTreatments } from "@/lib/db";
import { photoUrl, summarizeHours } from "@/lib/catalog";
import MapEmbed from "@/components/MapEmbed";
import HeroSlider, { type Slide } from "@/components/HeroSlider";
import { GoogleMapsIcon, WazeIcon } from "@/components/MapIcons";
import { CLINIC_ADDRESS, baseUrl, clinicWhatsapp, mapsUrl, wazeUrl } from "@/lib/clinic";

export const dynamic = "force-dynamic";

/** Aseguradoras de la red con las que se gestiona el reembolso (Red Access). */
const INSURERS: { name: string; img: string; h: number }[] = [
  { name: "BCI Seguros", img: "bci", h: 26 }, { name: "BICE Vida", img: "bicevida", h: 22 }, { name: "Vida Security", img: "vidasecurity", h: 20 },
  { name: "Sura", img: "sura", h: 26 }, { name: "Zurich", img: "zurich", h: 32 },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat = "todos" } = await searchParams;
  const [rawItems, team] = await Promise.all([listTreatments({ onlyActive: true }), listProfessionals({ onlyActive: true })]);
  const items = rawItems.map(({ id, name, cat, price, was, fromPrice, badge, photo }) =>
    ({ id, name, cat, price, was, fromPrice, badge, photo }));
  // Portada: el espino de ALBAR, el equipo (los que tienen foto) y los tratamientos.
  const slides: Slide[] = [
    { src: "/brand/hero.jpg", alt: "Logo de ALBAR sobre flores de espino" },
    ...team.filter(p => p.photo).map(p => ({ src: photoUrl(p.photo), alt: p.name, caption: [p.name, p.title].filter(Boolean).join(" · "), fit: "contain" as const })),
    { fit: "contain", src: "/img/albar/toxina.jpg", alt: "Frasco de toxina botulínica", caption: "Toxina botulínica" },
    { fit: "contain", src: "/img/albar/hialuronico.jpg", alt: "Caja de ácido hialurónico", caption: "Ácido hialurónico y rinomodelación" },
    { fit: "contain", src: "/img/albar/ecografia.jpg", alt: "Ecógrafo portátil junto a una pantalla con imagen de ecografía", caption: "Rellenos guiados por ecografía" },
    { fit: "contain", src: "/img/albar/piel.jpg", alt: "Piel limpia y uniforme", caption: "Calidad de piel" },
    { fit: "contain", src: "/img/albar/rejuran.jpg", alt: "Piel luminosa del rostro", caption: "Polinucleótidos Rejuran" },
    { fit: "contain", src: "/img/albar/maka-chaleco.jpg", alt: "Dra. Makarena Berenguela en la clínica", caption: "Dra. Makarena Berenguela" },
  ];
  const wa = clinicWhatsapp("Hola, quiero información sobre un tratamiento en ALBAR.");

  // Ficha de la clínica para Google (aparece en búsquedas locales y mapas).
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Dentist", name: "ALBAR Clínica Dental y Estética", url: baseUrl(),
    image: `${baseUrl()}/brand/hero.jpg`, address: { "@type": "PostalAddress", streetAddress: CLINIC_ADDRESS.split(",").slice(0, -1).join(",").trim(), addressLocality: "Viña del Mar", addressRegion: "Valparaíso", addressCountry: "CL" },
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
              <h1>Armonización <em>orofacial</em></h1>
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
            {/* La evaluación es la puerta de entrada a ambos grupos. */}
            <TreatmentCarousel id="esteticos" title={["Tratamientos", "estéticos"]} initialCat={cat}
              items={items.filter(t => t.cat !== "dental")} />
            <TreatmentCarousel id="dentales" title={["Tratamientos", "dentales"]} filters={false}
              items={items.filter(t => t.cat === "dental" || t.cat === "evaluacion")} />
            <p className="note">Precios referenciales en pesos chilenos. El valor final se confirma en la consulta según tu caso. El abono se descuenta del total.</p>
          </div>
        </section>

        {team.length > 0 && (
          <section className="team" id="equipo">
            <div className="wrap">
              <Carousel heading={<>Nuestro <em>equipo</em></>} label="Nuestro equipo"
                toolbar={<p className="muted tc-intro">Conoce a quienes te atienden y reserva directamente con cada uno.</p>}>
                {team.map((p, i) => (
                  <Link key={p.id} className="tc-card" href={`/equipo/${p.id}`} aria-label={`${p.name}, ${p.title}. Ver perfil y reservar`}>
                    <div className={`tc-photo${p.photo ? "" : " tc-empty"}`}>
                      {p.photo
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={photoUrl(p.photo)} alt={p.name} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src="/brand/symbol-sage.png" alt="" className="tc-symbol" />}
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

        <section className="insurance" id="seguros" aria-labelledby="seguros-t">
          <div className="wrap">
            <div className="ins-text">
              <p className="tag">Seguros complementarios</p>
              <h2 id="seguros-t">Usa tu seguro complementario</h2>
              <p className="muted">Agendas, te atiendes y gestionamos tu reembolso con Gerty, de forma automática en la mayoría de los seguros. El monto depende de tu plan y tu aseguradora.</p>
            </div>
            <div className="ins-side">
              <ul className="ins-list" aria-label="Aseguradoras">
                {INSURERS.map(x => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <li key={x.img}><img src={`/img/seguros/${x.img}.png`} alt={x.name} title={x.name} style={{ height: x.h }} loading="lazy" /></li>
                ))}
              </ul>
              <a className="btn btn-ghost btn-sm" href={wa ? clinicWhatsapp("Hola, quiero saber si puedo usar mi seguro complementario en ALBAR.")!.href : "/#contacto"} target={wa ? "_blank" : undefined} rel="noopener">
                ¿No ves el tuyo? Consúltanos
              </a>
            </div>
          </div>
        </section>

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
