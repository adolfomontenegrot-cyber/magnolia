import { requireAdmin } from "@/lib/auth";
import PanelCoupons from "@/components/PanelCoupons";
import { NewTreatmentForm, TreatmentRow } from "@/components/PanelTreatments";
import { CATS } from "@/lib/catalog";
import { listCoupons, listTreatments } from "@/lib/db";

export default async function TratamientosPage() {
  await requireAdmin();
  const [items, coupons] = await Promise.all([listTreatments(), listCoupons()]);
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Tratamientos y precios</h1>
      <p className="muted" style={{ marginTop: 0 }}>Los cambios se ven al instante en la web. Desmarca “Visible” para ocultar un tratamiento sin borrarlo. La duración define cuánto tiempo bloquea en la agenda. La foto y la etiqueta (por ejemplo “Navidad 🎁”) se ven en el carrusel de la portada; usa fotos verticales.</p>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Foto</th><th>Tratamiento</th><th>Espacio</th><th>Precio</th><th>Precio antes</th><th>Duración (min)</th><th>Etiqueta</th><th>Visible</th><th></th></tr></thead>
          <tbody>
            {items.map(t => <TreatmentRow key={t.id} t={{ id: t.id, name: t.name, cat: CATS[t.cat] || t.cat, price: t.price, was: t.was, duration: t.duration, badge: t.badge, active: t.active, photo: t.photo, room: t.room }} />)}
          </tbody>
        </table>
      </div>
      <section className="panel-box" style={{ marginTop: 24 }}>
        <h2>Agregar tratamiento</h2>
        <NewTreatmentForm cats={CATS} />
      </section>
      <PanelCoupons coupons={coupons} />
    </>
  );
}
