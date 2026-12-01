import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { CATS } from "@/lib/catalog";
import { listTreatments } from "@/lib/db";
import { clp } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Reservar hora · ALBAR Clínica Dental y Estética",
  description: "Elige tu tratamiento, revisa horarios disponibles en tiempo real y reserva tu hora online en ALBAR.",
};

export default async function ReservarIndexPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat } = await searchParams;
  const activeCat = cat && cat in CATS ? cat : "todas";
  const all = await listTreatments({ onlyActive: true });
  const cats = Object.keys(CATS).filter(k => all.some(t => t.cat === k));
  const list = activeCat === "todas" ? all : all.filter(t => t.cat === activeCat);

  return (
    <>
      <SiteHeader />
      <main className="wrap" style={{ padding: "36px 20px 64px", maxWidth: 1080 }}>
        <div style={{ marginBottom: 24 }}>
          <p className="eyebrow" style={{ marginBottom: 6 }}>Agenda online</p>
          <h1 style={{ margin: "0 0 8px", fontSize: "clamp(1.7rem, 3vw, 2.3rem)" }}>Reserva tu hora</h1>
          <p className="muted" style={{ margin: 0, maxWidth: "60ch" }}>
            Elige el servicio que necesitas para ver días y horas disponibles en tiempo real. Al reservar online accedes a precio preferencial.
          </p>
        </div>

        <nav aria-label="Filtrar por categoría" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
          <Link
            href="/reservar"
            className={activeCat === "todas" ? "btn btn-primary" : "btn btn-ghost"}
            style={{ fontSize: 13, padding: "7px 14px" }}
          >
            Todos ({all.length})
          </Link>
          {cats.map(k => (
            <Link
              key={k}
              href={`/reservar?cat=${k}`}
              className={activeCat === k ? "btn btn-primary" : "btn btn-ghost"}
              style={{ fontSize: 13, padding: "7px 14px" }}
            >
              {CATS[k]}
            </Link>
          ))}
        </nav>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
          {list.map(t => {
            const pct = t.was > t.price ? Math.round((1 - t.price / t.was) * 100) : 0;
            return (
              <article key={t.id} className="card" style={{ padding: 20, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                    <span className="tag">{CATS[t.cat] || t.cat} · {t.duration} min</span>
                    {pct > 0 ? (
                      <span className="tag" style={{ background: "var(--accent)", color: "#fff", borderColor: "var(--accent)" }}>−{pct}% online</span>
                    ) : t.badge ? (
                      <span className="tag">{t.badge}</span>
                    ) : null}
                  </div>
                  <h2 style={{ margin: "6px 0", fontSize: 19 }}>{t.name}</h2>
                  <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>{t.description}</p>
                </div>

                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)" }}>
                      {t.fromPrice ? "Desde " : ""}{clp(t.price)}
                    </div>
                    {t.was > t.price && (
                      <div className="muted" style={{ fontSize: 12, textDecoration: "line-through" }}>
                        En clínica {clp(t.was)}
                      </div>
                    )}
                  </div>
                  <Link href={`/reservar/${t.id}`} className="btn btn-primary" style={{ whiteSpace: "nowrap" }}>
                    Ver horarios
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
