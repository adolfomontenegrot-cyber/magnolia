import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatIcon } from "@/components/Icon";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { CATS, WEEKDAYS, photoUrl } from "@/lib/catalog";
import { getProfessional, listTreatments, treatmentIdsForProfessional } from "@/lib/db";
import { clp } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await getProfessional((await params).id);
  if (!p) return {};
  return {
    title: `${p.name} · ALBAR`,
    description: `${p.title || "Profesional de ALBAR"}. Revisa sus tratamientos y reserva tu hora online.`,
    openGraph: p.photo ? { images: [photoUrl(p.photo)] } : undefined,
  };
}

// Página propia de cada profesional: su foto, presentación, días y tratamientos, con reserva directa.
export default async function EquipoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProfessional(id);
  if (!p || !p.active) notFound();
  const [ids, allTreatments] = await Promise.all([treatmentIdsForProfessional(p.id), listTreatments({ onlyActive: true })]);
  const treatments = allTreatments.filter(t => ids.includes(t.id));
  const first = treatments.find(t => t.id === "evaluacion") || treatments[0];
  const days = [1, 2, 3, 4, 5, 6, 0].filter(d => p.hours[String(d)]).map(d => ({ d, h: p.hours[String(d)]! }));

  return (
    <>
      <SiteHeader compact />
      <main className="profile">
        <div className="wrap">
          <div className="crumbs"><Link href="/">Inicio</Link> / <Link href="/#equipo">Equipo</Link> / {p.name}</div>
          <div className="profile-top">
            <div className="pro-photo">
              {p.photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={photoUrl(p.photo)} alt={p.name} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src="/brand/symbol-sage.png" alt="" style={{ objectFit: "contain", padding: "30%" }} />}
            </div>
            <div>
              <span className="tag">{p.title}</span>
              <h1 style={{ margin: "8px 0 16px" }}>{p.name}</h1>
              {p.bio && <p className="bio">{p.bio}</p>}
              {p.fillsGaps && days.length > 0 && <p className="muted" style={{ marginTop: 20 }}>Atiende en los horarios disponibles de la clínica. Revisa sus horas libres al reservar.</p>}
              {!p.fillsGaps && days.length > 0 && (
                <>
                  <b style={{ display: "block", marginTop: 20 }}>Atiende en ALBAR</b>
                  <div className="days-chips">
                    {days.map(({ d, h }) => <span key={d}>{WEEKDAYS[d]} {h.open}–{h.close}</span>)}
                  </div>
                </>
              )}
              <div className="ctas">
                {first && <Link className="btn btn-primary" href={`/reservar/${first.id}?p=${p.id}`}>Reservar con {p.name.split(" ").slice(0, 2).join(" ")}</Link>}
                {p.id === "maka" && <Link className="btn btn-ghost" href="/dra-berenguela">Ver su web</Link>}
              </div>
            </div>
          </div>

          <section style={{ marginTop: 56 }}>
            <h2 style={{ fontSize: "clamp(2rem, 4vw, 2.8rem)", marginBottom: 20 }}>Tratamientos</h2>
            <div className="grid">
              {treatments.map(t => (
                <article className="card" key={t.id}>
                  <div className={`visual v-${t.cat}`}>{t.badge && <span className="badge">{t.badge}</span>}<CatIcon cat={t.cat} /></div>
                  <div className="body">
                    <span className="tag">{CATS[t.cat] || ""}</span>
                    <h3>{t.name}</h3>
                    <p>{t.description}</p>
                    <div className="price-row">
                      <div className="price">{t.fromPrice && <small>Desde</small>}{clp(t.price)}{t.was > t.price && <s>{clp(t.was)}</s>}</div>
                      <Link className="btn btn-primary btn-sm" href={`/reservar/${t.id}?p=${p.id}`}>Reservar</Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
