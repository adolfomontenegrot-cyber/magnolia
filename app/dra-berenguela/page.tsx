import Link from "next/link";
import { CookieSettingsLink } from "@/components/CookieBanner";
import { WEEKDAYS } from "@/lib/catalog";
import { getProfessional, getSettings, getTreatment } from "@/lib/db";
import { clp } from "@/lib/time";

export const dynamic = "force-dynamic";

// Datos editables de la web de la Maka. Los horarios salen de Panel → Profesionales.
const PRO_ID = "maka";
const ADDRESS = "7 Norte 645, oficina 906, Viña del Mar";
const INSTAGRAM = "dra.berenguela";
const BOOK = "/dra-berenguela/reservar";

const TREATMENTS = [
  { img: "toxina.jpg", alt: "Frasco de toxina botulínica sostenido por la Dra. Berenguela", pos: "40% 35%", title: "Toxina botulínica",
    text: "Frente, entrecejo, patas de gallo y maseteros para el bruxismo. Suaviza las líneas sin congelar tu expresión." },
  { img: "piel.jpg", alt: "La Dra. Berenguela mostrando una piel limpia y uniforme", pos: "50% 35%", title: "Calidad de piel",
    text: "Peeling Mesopeel, vitaminas y mesoterapia para manchas, textura y luminosidad." },
  { img: "hialuronico.jpg", alt: "La Dra. Berenguela con una caja de ácido hialurónico", pos: "55% 40%", title: "Ácido hialurónico y rinomodelación",
    text: "Por zona: ojeras, mentón, surcos y nariz. Siempre guiado por ecografía y sin cambios exagerados." },
  { img: "rejuran.jpg", alt: "Piel luminosa del rostro, manos en las sienes", pos: "55% 38%", title: "Polinucleótidos Rejuran",
    text: "S para cicatrices, I para ojeras y Healer para el rostro completo. 3 sesiones, cada 3 semanas." },
  { img: null, alt: "", pos: "", title: "Hilos PDO",
    text: "Hilos monofilamento que estimulan colágeno y mejoran la firmeza. No son hilos tensores." },
];

const shortTime = (t: string) => t.replace(/^0/, "").replace(":00", "");

export default async function DraBerenguela() {
  const [pro, evaluacion, settings] = await Promise.all([getProfessional(PRO_ID), getTreatment("evaluacion"), getSettings()]);
  const deposit = evaluacion ? Math.min(settings.deposit, evaluacion.price) : 0;
  const days = pro ? [1, 2, 3, 4, 5, 6, 0].filter(d => pro.hours[String(d)]) : [];
  const hoursText = pro ? days.map(d => `${WEEKDAYS[d]} ${shortTime(pro.hours[String(d)]!.open)} a ${shortTime(pro.hours[String(d)]!.close)}`).join(" · ") : "";
  const whatsapp = (process.env.NEXT_PUBLIC_WHATSAPP_MAKA || "").replace(/\D/g, "");
  const waHref = whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent("Hola Dra. Berenguela, quiero agendar una evaluación.")}` : "";
  const mapsQuery = encodeURIComponent(ADDRESS);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dentist",
    name: "Dra. Makarena Berenguela · Medicina estética",
    description: "Cirujano dentista dedicada a la estética de cara y cuello.",
    image: "/img/maka/hero.jpg",
    address: { "@type": "PostalAddress", streetAddress: "7 Norte 645, oficina 906", addressLocality: "Viña del Mar", addressRegion: "Valparaíso", addressCountry: "CL" },
    sameAs: [`https://www.instagram.com/${INSTAGRAM}/`],
    openingHoursSpecification: pro ? days.map(d => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d],
      opens: pro.hours[String(d)]!.open, closes: pro.hours[String(d)]!.close,
    })) : undefined,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header className="mk-header">
        <div className="mk-wrap">
          <a className="mk-brand" href="#inicio" aria-label="Dra. Makarena Berenguela, inicio">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/maka/logo-mb.png" alt="" width={45} height={42} />
            <span><b>Dra. Makarena Berenguela</b><small>Medicina estética</small></span>
          </a>
          <nav className="mk-nav" aria-label="Principal">
            <a href="#tratamientos">Tratamientos</a>
            <a href="#sobre-mi">Sobre mí</a>
            <a href="#evaluacion">Tu evaluación</a>
            <a href="#ubicacion">Ubicación</a>
            <Link className="mk-btn mk-btn-sm" href={BOOK}>Reserva tu evaluación</Link>
          </nav>
        </div>
      </header>

      <main>
        <section id="inicio" className="mk-hero">
          <div className="mk-wrap">
            <div className="mk-stack">
              <p className="mk-eyebrow">Cirujano dentista · Cara y cuello · Viña del Mar</p>
              <h1>Primero miro,<br />después inyecto.</h1>
              <p className="lead">Toxina, calidad de piel y rellenos para verte mejor sin perder la naturalidad. Antes de cada relleno reviso con ecografía bajo tu piel, para que te digan «te noto algo» sin saber qué te hiciste.</p>
              <div className="mk-ctas">
                <Link className="mk-btn" href={BOOK}>Reserva tu evaluación</Link>
                {waHref && (
                  <a className="mk-btn mk-btn-line" href={waHref} target="_blank" rel="noopener">
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.2A8.5 8.5 0 1 1 21 11.5z" /></svg>
                    WhatsApp
                  </a>
                )}
              </div>
              <p className="tagline">Ciencia que realza tu mejor versión.</p>
            </div>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/img/maka/hero.jpg" alt="La Dra. Makarena Berenguela sonriendo, sentada en el estudio" width={1400} height={928} />
            </figure>
          </div>
        </section>

        <section className="mk-seals" aria-label="Lo que me define">
          <div className="mk-wrap">
            <p>Rellenos con ecografía</p><p>Solo cara y cuello</p><p>Resultados naturales</p><p>Cercanía y confianza</p>
          </div>
        </section>

        <section className="mk-section mk-dark mk-eco" aria-labelledby="eco-titulo">
          <div className="mk-wrap mk-split">
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/img/maka/eco-labio-inferior.jpg" alt="Ecografía del labio inferior con las capas numeradas: piel, músculo orbicular, cara interna del labio y dientes" width={1400} height={611} loading="lazy" />
              <figcaption>
                <span className="mk-eyebrow">Labio inferior, visto por dentro</span>
                <span className="labels"><span>1 · Piel</span><span>2 · Músculo orbicular</span><span>3 · Cara interna del labio</span><span>4 · Dientes</span></span>
              </figcaption>
            </figure>
            <div className="mk-stack" style={{ gap: 28 }}>
              <div className="mk-stack" style={{ gap: 12 }}>
                <p className="mk-eyebrow">Rellenos guiados por ecografía</p>
                <h2 id="eco-titulo" className="mk-h2">Inyectar viendo, no adivinando.</h2>
              </div>
              <div className="mk-point"><h3>Veo qué hay bajo tu piel</h3><p>Antes de poner ácido hialurónico reviso vasos y capas de la zona, en tiempo real.</p></div>
              <div className="mk-point"><h3>Precisión al milímetro</h3><p>Como dentista trabajo en una zona muy pequeña: noto si algo quedó 1 mm más corrido.</p></div>
              <div className="mk-point"><h3>Reviso tus rellenos anteriores</h3><p>Si ya tienes ácido hialurónico de otro tratamiento, lo ubico con la eco antes de agregar nada.</p></div>
            </div>
          </div>
        </section>

        <section id="sobre-mi" className="mk-section mk-about" aria-labelledby="sobre-titulo">
          <div className="mk-wrap mk-split">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/maka/retrato.jpg" alt="Retrato de la Dra. Makarena Berenguela" width={1400} height={1394} loading="lazy" style={{ maxWidth: 460 }} />
            <div className="mk-stack" style={{ gap: 18 }}>
              <p className="mk-eyebrow">Sobre mí</p>
              <h2 id="sobre-titulo" className="mk-h2">Dentista, y por eso conozco tu cara por dentro.</h2>
              <p>Soy Makarena, cirujano dentista, de Antofagasta. La odontología me dio lo que más importa al inyectar: anatomía de cabeza y cuello, y manos acostumbradas a trabajar en milímetros.</p>
              <p>Por eso trabajo solo cara y cuello. Te digo con honestidad qué te conviene y qué no, y buscamos que te veas como tú, mejor.</p>
              <p>La estética no es solo superficial: también ayudamos a sanar.</p>
            </div>
          </div>
        </section>

        <section className="mk-section" style={{ paddingTop: 0 }} aria-labelledby="consulta-titulo">
          <div className="mk-wrap mk-stack" style={{ gap: 32 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "12px 32px" }}>
              <div className="mk-stack" style={{ gap: 12 }}>
                <p className="mk-eyebrow">La consulta</p>
                <h2 id="consulta-titulo" className="mk-h2">Donde te atiendo.</h2>
              </div>
              <p style={{ color: "var(--mk-muted)" }}>{ADDRESS}</p>
            </div>
            <div className="mk-gallery">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/img/maka/consulta-1.jpg" alt="La Dra. Berenguela sonriendo en la consulta" width={933} height={1400} loading="lazy" style={{ objectPosition: "30% 40%" }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/img/maka/consulta-2.jpg" alt="La Dra. Berenguela en la puerta del box de atención" width={933} height={1400} loading="lazy" style={{ objectPosition: "50% 45%" }} />
            </div>
          </div>
        </section>

        <section id="tratamientos" className="mk-section mk-paper" aria-labelledby="trat-titulo">
          <div className="mk-wrap">
            <div className="mk-center">
              <p className="mk-eyebrow">Tratamientos</p>
              <h2 id="trat-titulo" className="mk-h2">Pocos tratamientos, bien hechos.</h2>
            </div>
            <div className="mk-cards">
              {TREATMENTS.map(t => (
                <article className="mk-card" key={t.title}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {t.img
                    ? <img src={`/img/maka/${t.img}`} alt={t.alt} width={933} height={1400} loading="lazy" style={{ objectPosition: t.pos }} />
                    : <div className="mk-card-mark" aria-hidden="true"><img src="/img/maka/logo-mb.png" alt="" width={90} height={84} /></div>}
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                  <Link className="more" href={BOOK}>Consultar en tu evaluación →</Link>
                </article>
              ))}
              <div className="mk-card mk-card-dark">
                <h3>¿No sabes por dónde partir?</h3>
                <p>En la evaluación vemos juntas qué necesitas y qué no.</p>
                <Link className="mk-btn mk-btn-sm" href={BOOK}>Reserva tu evaluación</Link>
              </div>
            </div>
          </div>
        </section>

        <section id="evaluacion" className="mk-section" aria-labelledby="eval-titulo">
          <div className="mk-wrap mk-split" style={{ alignItems: "start" }}>
            <div className="mk-stack" style={{ gap: 14 }}>
              <p className="mk-eyebrow">Tu evaluación</p>
              <h2 id="eval-titulo" className="mk-h2">Todo parte con una conversación.</h2>
              <p style={{ color: "var(--mk-text)" }}>Me cuentas qué te preocupa, reviso tu rostro y te digo con honestidad qué te conviene y qué no. El valor de cada tratamiento lo vemos ahí, según lo que necesites.</p>
              <div style={{ paddingTop: 8 }}><Link className="mk-btn" href={BOOK}>Reserva tu evaluación</Link></div>
            </div>
            <div className="mk-facts">
              <div><b>{evaluacion?.duration || 30} minutos</b><span>Evaluación y plan de tratamiento hecho para tu rostro.</span></div>
              {deposit > 0 && <div><b>Abono de {clp(deposit)}</b><span>Se paga online al reservar, para asegurar tu hora.</span></div>}
              <div><b>Eliges día y hora</b><span>Ves mis horas libres y reservas en un par de minutos, sin esperar respuesta.</span></div>
            </div>
          </div>
        </section>

        <section className="mk-quote" aria-label="Frase" style={{ background: "#E9E9E9" }}>
          <div style={{ background: "var(--mk-bg)" }}>
            <blockquote>Ven y descubre cómo realzar tu esencia, sin perder lo que te hace única.</blockquote>
            <p className="mk-eyebrow">Dra. Makarena Berenguela</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/maka/frase.jpg" alt="La Dra. Makarena Berenguela concentrada durante un tratamiento" width={855} height={1400} loading="lazy" />
        </section>

        <section id="ubicacion" className="mk-section mk-dark" aria-labelledby="ubic-titulo">
          <div className="mk-wrap mk-stack" style={{ gap: 18, maxWidth: 760, marginInline: "auto" }}>
            <p className="mk-eyebrow">Agenda y ubicación</p>
            <h2 id="ubic-titulo" className="mk-h2">Conversemos en una evaluación.</h2>
            <div className="mk-info">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D2B079" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
              <p>{ADDRESS}</p>
            </div>
            {hoursText && (
              <div className="mk-info">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D2B079" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                <p>{hoursText}</p>
              </div>
            )}
            <div className="mk-ctas" style={{ paddingTop: 8 }}>
              <Link className="mk-btn" href={BOOK}>Reserva tu evaluación</Link>
              {waHref && <a className="mk-btn mk-btn-line" href={waHref} target="_blank" rel="noopener">WhatsApp</a>}
            </div>
            <div className="mk-links">
              <a href={`https://waze.com/ul?q=${mapsQuery}&navigate=yes`} target="_blank" rel="noopener">Abrir en Waze</a>
              <a href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`} target="_blank" rel="noopener">Abrir en Google Maps</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="mk-footer">
        <div className="mk-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/maka/logo-footer.png" alt="Dra. Makarena Berenguela, medicina estética" width={529} height={272} />
          <div style={{ display: "grid", gap: 6 }}>
            <span>Cirujano dentista · Atiende en ALBAR Clínica Dental y Estética</span>
            <span style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px" }}>
              <a href={`https://www.instagram.com/${INSTAGRAM}/`} target="_blank" rel="noopener">Instagram @{INSTAGRAM}</a>
              <Link href="/">ALBAR</Link>
              <Link href="/privacidad">Política de privacidad</Link>
              <CookieSettingsLink />
            </span>
          </div>
        </div>
      </footer>

      <div className="mk-float">
        <Link className="mk-btn" href={BOOK}>Reserva tu evaluación</Link>
      </div>
    </>
  );
}
