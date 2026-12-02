import { canManageChair, requireStaff } from "@/lib/auth";
import Link from "next/link";
import AgendaCalendar, { type CalDayData, type CalSpan } from "@/components/AgendaCalendar";
import PanelReplacements, { type ReplacementView } from "@/components/PanelReplacements";
import { CHAIR_BLOCK, calendarBusyOn } from "@/lib/agenda";
import { blocksFrom, getBooking, getSettings, listBookings, listProfessionals, listReplacements, listTreatments, offersFor, professionalsForTreatment, type Booking, type Professional, type Settings } from "@/lib/db";
import { inventoryAlerts } from "@/lib/inventory";
import { bookingPatientIds, getPatient, linkPendingBookings } from "@/lib/records";
import { canCover } from "@/lib/replacements";
import { shiftsOf } from "@/lib/slots";
import { syncCalendars } from "@/lib/sync";
import { addDays, clp, formatDateLong, isValidDate, todayCL, weekday } from "@/lib/time";

function subtractSpans(base: CalSpan[], cut: CalSpan[]): CalSpan[] {
  let out = base;
  for (const c of cut) {
    out = out.flatMap(b => {
      if (c.e <= b.s || c.s >= b.e) return [b];
      const parts: CalSpan[] = [];
      if (c.s > b.s) parts.push({ s: b.s, e: c.s });
      if (c.e < b.e) parts.push({ s: c.e, e: b.e });
      return parts;
    });
  }
  return out;
}

function mergeSpans(list: CalSpan[]): CalSpan[] {
  const sorted = [...list].filter(x => x.e > x.s).sort((a, b) => a.s - b.s);
  const out: CalSpan[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.s <= last.e) last.e = Math.max(last.e, s.e);
    else out.push({ ...s });
  }
  return out;
}

async function effectiveShifts(targetPros: Professional[], allPros: Professional[], date: string, settings: Settings, cal: Awaited<ReturnType<typeof calendarBusyOn>>): Promise<CalSpan[]> {
  const primaryShifts: CalSpan[] = [];
  for (const p of allPros.filter(x => x.active && !x.fillsGaps)) {
    primaryShifts.push(...(await shiftsOf(p, date, settings, cal)));
  }
  const spans: CalSpan[] = [];
  for (const p of targetPros) {
    const mine = await shiftsOf(p, date, settings, cal);
    if (!mine.length) continue;
    spans.push(...(p.fillsGaps ? subtractSpans(mine, primaryShifts) : mine));
  }
  return mergeSpans(spans);
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function dayMeta(iso: string) {
  const dt = new Date(iso + "T12:00:00Z");
  const wd = capitalize(dt.toLocaleDateString("es-CL", { weekday: "long", timeZone: "UTC" }));
  const wdShort = capitalize(dt.toLocaleDateString("es-CL", { weekday: "short", timeZone: "UTC" }).replace(".", ""));
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return { label: `${wd} ${dd}/${mm}`, short: `${wdShort} ${dt.getUTCDate()}`, dayNum: dt.getUTCDate() };
}

function mondayOf(iso: string) {
  const wd = weekday(iso);
  const offset = wd === 0 ? -6 : 1 - wd;
  return addDays(iso, offset);
}

function monthGridDates(iso: string): { dates: string[]; monthPrefix: string; monthLabel: string } {
  const first = iso.slice(0, 7) + "-01";
  const dt = new Date(first + "T12:00:00Z");
  const monthLabel = capitalize(dt.toLocaleDateString("es-CL", { month: "long", year: "numeric", timeZone: "UTC" }));
  const start = mondayOf(first);
  const dates: string[] = [];
  for (let i = 0; i < 42; i++) dates.push(addDays(start, i));
  if (!dates[35].startsWith(iso.slice(0, 7))) dates.length = 35;
  return { dates, monthPrefix: iso.slice(0, 7), monthLabel };
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ d?: string; p?: string; v?: string; paciente?: string; t?: string }> }) {
  const user = await requireStaff();
  const isPro = user.kind === "pro";
  const canChair = canManageChair(user);
  const sp = await searchParams;
  await syncCalendars();
  await linkPendingBookings();
  const today = todayCL();
  const day = sp.d && isValidDate(sp.d) ? sp.d : today;
  const view: "dia" | "semana" | "mes" = sp.v === "semana" || sp.v === "mes" ? sp.v : "dia";
  const nowIso = new Date().toISOString();
  const [settings, pros, rawTreatments, stockAlerts, pt] = await Promise.all([
    getSettings(),
    listProfessionals(),
    listTreatments(),
    isPro ? Promise.resolve({ low: [], expiring: [] }) : inventoryAlerts(),
    sp.paciente ? getPatient(sp.paciente) : Promise.resolve(null),
  ]);
  const proFilter = isPro ? user.id : pros.some(p => p.id === sp.p) ? sp.p! : "";
  const qs = (d: string, p = proFilter, v = view) => `/panel?d=${d}${v !== "dia" ? `&v=${v}` : ""}${p && !isPro ? `&p=${p}` : ""}`;

  let calDates: string[] = [day];
  let monthPrefix = day.slice(0, 7);
  let monthLabel = "";
  if (view === "semana") {
    const mon = mondayOf(day);
    calDates = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  } else if (view === "mes") {
    const g = monthGridDates(day);
    calDates = g.dates;
    monthPrefix = g.monthPrefix;
    monthLabel = g.monthLabel;
  }
  const minDate = [today, calDates[0]].sort()[0];
  const maxDate = [addDays(today, 6), calDates[calDates.length - 1]].sort()[1];
  const range = await listBookings(minDate, maxDate);

  const shown = (b: Booking): Booking => (b.status === "pendiente_pago" && b.expiresAt && b.expiresAt < nowIso ? { ...b, status: "expirada" } : b);
  const all = range.map(shown).filter(b => !proFilter || b.professionalId === proFilter);
  const visibleOnGrid = (b: Booking) =>
    b.status === "confirmada" || b.status === "en_espera" || b.status === "atendiendose" || b.status === "atendida" || b.status === "no_asiste" || b.status === "pendiente_pago" || b.status === "pendiente_permiso";

  const alerts = all.filter(b => b.paymentStatus === "approved_sin_hora" && b.status !== "cancelada");
  const gridBookings = all.filter(visibleOnGrid);
  const patientIds = await bookingPatientIds(gridBookings.map(b => b.id));
  const treatments = rawTreatments.map(t => ({ id: t.id, name: t.name, price: t.price, duration: t.duration, room: t.room }));
  const proName = (id: string) => pros.find(p => p.id === id)?.name || id;
  const prefill = pt ? { id: pt.id, firstName: pt.firstName, lastName1: pt.lastName1, lastName2: pt.lastName2, phone: pt.phone, email: pt.email, rut: pt.rut } : null;

  const blockSources = proFilter ? [proFilter, CHAIR_BLOCK] : [...pros.map(p => p.id), CHAIR_BLOCK];
  const dbBlocks = (await Promise.all(blockSources.map(src => blocksFrom(src, calDates[0]))))
    .flat()
    .filter(b => b.date <= calDates[calDates.length - 1]);

  const uniquePids = [...new Set(Object.values(patientIds))];
  const patMap = Object.fromEntries(
    await Promise.all(uniquePids.map(async pid => [pid, await getPatient(pid)] as const)),
  );

  const targetPros = proFilter ? pros.filter(p => p.id === proFilter) : pros.filter(p => p.active);
  const headerTitle = proFilter ? proName(proFilter) : "Magnolia Derm · 2 Salas + 1 Pabellón";

  const calDays: CalDayData[] = await Promise.all(calDates.map(async d => {
    const cal = await calendarBusyOn(d);
    const meta = dayMeta(d);
    const shifts = await effectiveShifts(targetPros, pros, d, settings, cal);
    const savedOnDay = dbBlocks.filter(b => b.date === d);
    const matchSaved = (whoId: string, start: string, end: string) =>
      savedOnDay.find(b => b.professionalId === whoId && b.start === start && b.end === end);

    const dayBlocks = [
      ...cal.chair.map(i => {
        const hit = matchSaved(CHAIR_BLOCK, i.start, i.end);
        return {
          id: hit?.id,
          canRemove: hit ? canChair : false,
          date: d, start: i.start, end: i.end,
          label: i.title || "Centro bloqueado", who: "Todos los espacios",
        };
      }),
      ...Object.entries(cal.pros)
        .filter(([id]) => (proFilter ? id === proFilter : true))
        .flatMap(([id, items]) => items.map(i => {
          const hit = matchSaved(id, i.start, i.end);
          return {
            id: hit?.id,
            canRemove: hit ? (!isPro || id === user.id) : false,
            date: d, start: i.start, end: i.end,
            label: i.title || "Bloqueado", who: proFilter ? "" : proName(id),
          };
        })),
    ];

    const dayBookings = gridBookings.filter(b => b.date === d).map(b => {
      const pid = patientIds[b.id];
      const pat = pid ? patMap[pid] : null;
      return {
        id: b.id,
        date: b.date,
        start: b.start,
        end: b.end,
        name: b.name,
        rut: pat?.rut || "",
        phone: b.phone || pat?.phone || "",
        email: b.email || pat?.email || "",
        treatmentName: b.treatmentName,
        professionalName: proFilter ? "" : b.professionalName,
        price: b.price,
        deposit: b.deposit,
        note: b.note,
        source: b.source,
        status: b.status,
        kind: b.kind,
        room: b.room,
        canAttend: b.kind === "paciente" && (b.status === "confirmada" || b.status === "en_espera" || b.status === "atendiendose" || b.status === "atendida") && b.date <= today,
        patientId: pid,
      };
    });

    return {
      date: d,
      label: meta.label,
      short: meta.short,
      dayNum: meta.dayNum,
      inMonth: d.startsWith(monthPrefix),
      shifts,
      blocks: dayBlocks,
      bookings: dayBookings,
    };
  }));

  const pendingReps = await listReplacements({ pendingOnly: true });
  const replacements: ReplacementView[] = [];
  for (const r of pendingReps) {
    const b = await getBooking(r.bookingId);
    if (!b || b.status !== "confirmada" || b.date < today) continue;
    const offers = await offersFor(r.id);
    const answers = Object.fromEntries(offers.map(o => [o.professionalId, o.answer]));
    const candPros = await professionalsForTreatment(b.treatmentId);
    const candidates = [];
    for (const p of candPros) {
      if (await canCover(p, b)) candidates.push({ id: p.id, name: p.name, answer: answers[p.id] || "" });
    }
    replacements.push({
      id: r.id, status: r.status,
      title: `${proName(r.fromProfessionalId)} no puede: ${b.treatmentName}, ${formatDateLong(b.date).toLowerCase()} ${b.start}`,
      detail: `${b.name} · ${b.phone}${b.email ? ` · ${b.email}` : ""}. ${r.status === "abierta" ? "Esperando respuesta; el primero que diga que sí se la queda." : ""}`,
      candidates,
    });
  }

  return (
    <>
      <div className="ag-top">
        <h1>{isPro ? `Agenda de ${user.name}` : "Agenda"}</h1>
        {!isPro && (
          <nav className="chips" style={{ margin: 0 }} aria-label="Ver agenda de">
            <a className="chip" href={qs(day, "")} aria-pressed={!proFilter}>Todos</a>
            {pros.map(p => <a key={p.id} className="chip" href={qs(day, p.id)} aria-pressed={proFilter === p.id}>{p.name}</a>)}
          </nav>
        )}
      </div>

      {!isPro && <PanelReplacements items={replacements} />}
      {(stockAlerts.low.length > 0 || stockAlerts.expiring.length > 0) && (
        <div className="mock-banner"><b>Inventario:</b> {[...stockAlerts.low.map(p => `queda poco ${p.name} (${p.stock} ${p.unit})`), ...stockAlerts.expiring.map(l => `${l.productName} lote ${l.lot} vence pronto`)].join(" · ")}. <Link href="/panel/inventario">Ver inventario</Link></div>
      )}
      {alerts.map(b => (
        <div className="mock-banner" key={b.id} style={{ background: "var(--danger-soft)" }}>
          <b>Pago sin hora:</b> {b.name} pagó {clp(b.deposit)} para {formatDateLong(b.date)} {b.start}, pero esa hora ya estaba tomada. Contáctalo para reagendar o devolver el abono.
        </div>
      ))}

      <AgendaCalendar
        view={view}
        day={day}
        today={today}
        proFilter={proFilter}
        headerTitle={headerTitle}
        monthLabel={monthLabel}
        days={calDays}
        treatments={treatments}
        professionals={pros.map(p => ({ id: p.id, name: p.name }))}
        isPro={isPro}
        currentProName={user.name}
        canChair={canChair}
        prefill={prefill}
        defaultTreatment={sp.t}
      />
    </>
  );
}
