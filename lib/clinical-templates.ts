// Plantillas de la ficha clínica y de los consentimientos. Se usan en el panel (formularios) y en el servidor (validación).
// Los textos de consentimiento son un borrador: la profesional responsable debe revisarlos antes de usarlos.

export type Field =
  | { key: string; label: string; type: "text" | "textarea" | "date" | "number"; hint?: string; presets?: Record<string, string> }
  | { key: string; label: string; type: "yesno"; detail?: string; alert?: string } // alert: texto del aviso si la respuesta es sí
  | { key: string; label: string; type: "select"; options: string[] }
  | { key: string; label: string; type: "zones" }
  | { key: string; label: string; type: "products" }
  | { key: string; label: string; type: "signature"; who: "paciente" | "profesional"; declaration?: string };

export type Section = { title: string; fields: Field[] };
export type FormTemplate = { id: string; name: string; description: string; sections: Section[] };

/** Zonas del rostro (x, y en porcentaje sobre el dibujo). */
export type FaceZone = { id: string; label: string; x: number; y: number; side: "left" | "right"; ly: number };

export const ZONES: FaceZone[] = [
  // Columna izquierda
  { id: "entrecejo", label: "Entrecejo", x: 50, y: 38, side: "left", ly: 102 },
  { id: "temporal", label: "Zona temporal", x: 27, y: 38, side: "left", ly: 139 },
  { id: "patas-gallo", label: "Patas de gallo", x: 31, y: 44, side: "left", ly: 176 },
  { id: "nariz", label: "Nariz", x: 50, y: 54, side: "left", ly: 213 },
  { id: "surcos", label: "Pliegues nasogenianos", x: 42, y: 59, side: "left", ly: 250 },
  { id: "labios-volumen", label: "Volumen de labios", x: 50, y: 66, side: "left", ly: 287 },
  { id: "labios-contorno", label: "Contorno de labios", x: 47, y: 69, side: "left", ly: 324 },
  { id: "mandibula", label: "Línea de mandíbula", x: 36, y: 74, side: "left", ly: 361 },
  { id: "menton", label: "Mentón", x: 50, y: 76, side: "left", ly: 398 },
  // Columna derecha
  { id: "frente", label: "Frente", x: 50, y: 27, side: "right", ly: 102 },
  { id: "glabela", label: "Líneas glabelares", x: 54, y: 37, side: "right", ly: 144 },
  { id: "ojeras", label: "Ojeras", x: 62, y: 47, side: "right", ly: 186 },
  { id: "pomulos", label: "Pómulos / mejillas", x: 67, y: 54, side: "right", ly: 228 },
  { id: "masetero", label: "Masetero", x: 71, y: 63, side: "right", ly: 270 },
  { id: "comisuras", label: "Comisuras orales", x: 60, y: 66, side: "right", ly: 312 },
  { id: "marionetas", label: "Líneas de marionetas", x: 58, y: 70, side: "right", ly: 354 },
  { id: "cuello", label: "Cuello", x: 56, y: 86, side: "right", ly: 396 },
];

const yes = (key: string, label: string, alert?: string, detail = "Detalle") => ({ key, label, type: "yesno" as const, detail, alert });

/** Indicaciones post tratamiento listas para usar (la profesional las ajusta antes de entregarlas). */
export const INDICATIONS: Record<string, string> = {
  "Ácido hialurónico": `- Puede haber hinchazón, sensibilidad y moretones por 3 a 7 días. Es normal.
- Frío local (envuelto en un paño) 10 minutos varias veces el primer día.
- No masajear ni presionar la zona salvo que te lo indiquemos.
- Evitar maquillaje por 12 horas, y ejercicio intenso, sauna, piscina y alcohol por 48 horas.
- Si tienes dolor intenso, la piel se pone pálida, morada o con manchas, o ves borroso: escríbenos de inmediato.
- Control en 15 días.`,
  "Toxina botulínica": `- No acostarte ni agachar la cabeza por 4 horas.
- No masajear ni presionar la zona por 24 horas.
- Evitar ejercicio intenso, sauna y alcohol el día de la aplicación.
- El efecto comienza entre 3 y 14 días después.
- Control en 15 días para evaluar y retocar si hace falta.`,
  "Bioestimuladores": `- Puede haber hinchazón y moretones por algunos días.
- Masajear la zona 5 minutos, 5 veces al día, por 5 días (regla 5-5-5), si te lo indicamos.
- Evitar sol directo, sauna y ejercicio intenso por 48 horas.
- El resultado es progresivo: se ve en 4 a 8 semanas.`,
  "Peeling / piel": `- Usar protector solar FPS 50 cada 3 horas y evitar el sol directo.
- No arrancar la piel que se descama.
- Usar solo limpiador suave e hidratante por 5 días; nada de ácidos ni retinoides.
- Si hay ardor intenso, ampollas o costras, escríbenos.`,
};

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "anamnesis", name: "Anamnesis", description: "Antecedentes de salud. Se hace en la primera visita y se actualiza si algo cambia.",
    sections: [
      { title: "Consulta", fields: [
        { key: "motivo", label: "Motivo de consulta", type: "textarea" },
        { key: "ocupacion", label: "Ocupación", type: "text" },
      ] },
      { title: "Antecedentes", fields: [
        yes("alergias", "¿Tiene alergias? (medicamentos, anestesia, látex, alimentos)", "Alergias"),
        yes("medicamentos", "¿Toma medicamentos?"),
        yes("anticoagulantes", "¿Toma anticoagulantes, aspirina u omega 3?", "Anticoagulantes / aspirina"),
        yes("embarazo", "¿Está embarazada o en lactancia?", "Embarazo o lactancia"),
        yes("coagulacion", "¿Problemas de coagulación o moretones fáciles?", "Problemas de coagulación"),
        yes("autoinmune", "¿Enfermedad autoinmune? (lupus, artritis, tiroides, otra)", "Enfermedad autoinmune"),
        yes("neuromuscular", "¿Enfermedad neuromuscular? (miastenia gravis, ELA)", "Enfermedad neuromuscular: contraindica toxina"),
        yes("herpes", "¿Herpes labial recurrente?", "Herpes labial recurrente"),
        yes("cronicas", "¿Diabetes, hipertensión u otra enfermedad crónica?"),
        yes("oncologico", "¿Cáncer o tratamiento oncológico (actual o pasado)?", "Antecedente oncológico"),
        yes("tratamiento-medico", "¿Está en algún tratamiento médico actualmente?"),
      ] },
      { title: "Estética previa", fields: [
        yes("esteticos-previos", "¿Tratamientos estéticos previos? (qué, dónde y cuándo)"),
        yes("permanentes", "¿Rellenos permanentes o sustancias desconocidas inyectadas en la zona?", "Relleno permanente / sustancia desconocida en la zona"),
        yes("cirugias", "¿Cirugías faciales previas?"),
        yes("dermatologicos", "¿Tratamientos dermatológicos actuales? (retinoides, isotretinoína, peelings)", "Tratamiento dermatológico en curso"),
        yes("fuma", "¿Fuma?", undefined, "Cuánto"),
      ] },
      { title: "Cierre", fields: [
        { key: "observaciones", label: "Observaciones", type: "textarea" },
        { key: "firma-paciente", label: "Firma del paciente", type: "signature", who: "paciente",
          declaration: "Declaro que la información entregada es verdadera y completa, y que avisaré si cambia." },
      ] },
    ],
  },
  {
    id: "evaluacion-facial", name: "Evaluación facial", description: "Estado de la piel y del rostro antes de planificar.",
    sections: [
      { title: "Piel", fields: [
        { key: "tipo-piel", label: "Tipo de piel", type: "select", options: ["Normal", "Seca", "Grasa", "Mixta", "Sensible"] },
        { key: "espesor", label: "Espesor de la piel", type: "select", options: ["Fina", "Media", "Gruesa"] },
        { key: "hidratacion", label: "Hidratación", type: "select", options: ["Buena", "Regular", "Deshidratada"] },
        { key: "sensibilidad", label: "Sensibilidad", type: "select", options: ["Baja", "Media", "Alta"] },
        { key: "glogau", label: "Escala de Glogau", type: "select", options: ["I · sin arrugas", "II · arrugas en movimiento", "III · arrugas en reposo", "IV · solo arrugas"] },
        { key: "fototipo", label: "Fototipo (Fitzpatrick)", type: "select", options: ["I", "II", "III", "IV", "V", "VI"] },
        yes("manchas", "¿Manchas?"),
        yes("cicatrices", "¿Cicatrices en la zona?"),
        yes("rosacea", "¿Rosácea, acné activo o lesiones en la zona?", "Lesiones activas en la zona"),
      ] },
      { title: "Rostro", fields: [
        { key: "zonas", label: "Zonas a mejorar", type: "zones" },
        { key: "asimetrias", label: "Asimetrías y proporciones", type: "textarea" },
        { key: "observaciones", label: "Observaciones", type: "textarea" },
      ] },
    ],
  },
  {
    id: "plan", name: "Plan de tratamiento", description: "Zonas a tratar con producto, cantidad y lote.",
    sections: [
      { title: "Plan", fields: [
        { key: "zonas", label: "Zonas a tratar", type: "zones" },
        { key: "detalle", label: "Detalle", type: "products" },
        { key: "observaciones", label: "Observaciones e indicaciones", type: "textarea" },
        { key: "control", label: "Próximo control", type: "date" },
        { key: "firma-profesional", label: "Firma de la profesional", type: "signature", who: "profesional" },
      ] },
    ],
  },
  {
    id: "evolucion", name: "Registro de evolución", description: "Lo que se hizo en cada sesión.",
    sections: [
      { title: "Sesión", fields: [
        { key: "sesion", label: "N° de sesión", type: "number" },
        { key: "fecha", label: "Fecha", type: "date" },
        { key: "tratamiento", label: "Tratamiento", type: "text" },
        { key: "detalle", label: "Producto, cantidad y lote", type: "products" },
        { key: "evolucion", label: "Evolución y respuesta al tratamiento", type: "textarea" },
        { key: "indicaciones", label: "Indicaciones", type: "textarea" },
        { key: "control", label: "Próximo control", type: "date" },
      ] },
    ],
  },
  {
    id: "capilar", name: "Evaluación capilar", description: "Estado del cabello y cuero cabelludo antes de un tratamiento capilar.",
    sections: [
      { title: "Evaluación", fields: [
        { key: "cantidad", label: "Cantidad de cabello", type: "select", options: ["Abundante", "Normal", "Escasa", "Muy escasa"] },
        { key: "patron", label: "Patrón de caída", type: "select", options: ["Difuso", "Entradas", "Coronilla", "Placas", "Línea media (femenino)"] },
        { key: "ludwig-norwood", label: "Escala (Ludwig / Norwood)", type: "text" },
        { key: "cuero", label: "Cuero cabelludo", type: "select", options: ["Normal", "Graso", "Seco", "Descamación", "Irritado"] },
        { key: "tiempo", label: "Hace cuánto nota la caída", type: "text" },
        yes("estres", "¿Estrés, cambio de peso, parto o enfermedad en los últimos 6 meses?"),
        yes("tiroides", "¿Problemas de tiroides o anemia?"),
        { key: "folio", label: "Folio de primera sesión / fotos de referencia", type: "text" },
        { key: "observaciones", label: "Observaciones", type: "textarea" },
      ] },
    ],
  },
  {
    id: "receta", name: "Receta / indicaciones", description: "Indicaciones post tratamiento o receta, con firma, para imprimir o mandar por WhatsApp.",
    sections: [
      { title: "Documento", fields: [
        { key: "tipo", label: "Tipo", type: "select", options: ["Indicaciones post tratamiento", "Receta"] },
        { key: "texto", label: "Indicaciones", type: "textarea", presets: INDICATIONS },
        { key: "firma-profesional", label: "Firma de la profesional", type: "signature", who: "profesional" },
      ] },
    ],
  },
];

export const formTemplate = (id: string) => FORM_TEMPLATES.find(t => t.id === id);

/* Consentimientos */
export type ConsentTemplate = { id: string; name: string; body: string };

const COMMON = `Declaro que:
- El/la profesional tratante me explicó en qué consiste el procedimiento, sus beneficios, alternativas y que los resultados varían en cada persona y no están garantizados.
- Informé con la verdad mis antecedentes de salud, medicamentos y tratamientos previos.
- Recibí y entendí las indicaciones de cuidado posteriores y me comprometo a cumplirlas y a asistir a los controles.
- Pude hacer todas mis preguntas y fueron respondidas.
- Sé que puedo retirar este consentimiento antes del procedimiento.

Declaro que he leído, comprendido y aceptado esta información, y otorgo mi consentimiento libre e informado para el procedimiento indicado.`;

export const CONSENT_TEMPLATES: ConsentTemplate[] = [
  { id: "hialuronico", name: "Ácido hialurónico (rellenos)", body: `Procedimiento: infiltración de ácido hialurónico en las zonas acordadas.

Riesgos y efectos posibles: hinchazón, enrojecimiento, dolor, moretones y sensibilidad en la zona por algunos días; asimetrías leves; nódulos o irregularidades; infección; reacción alérgica; reactivación de herpes labial. En casos poco frecuentes, oclusión vascular, que puede causar daño de la piel y, de forma excepcional, alteraciones de la visión; ante dolor intenso, palidez o cambio de color de la piel debo avisar de inmediato. El ácido hialurónico es reabsorbible y su duración depende de la zona y de cada persona.

${COMMON}` },
  { id: "toxina", name: "Toxina botulínica", body: `Procedimiento: aplicación de toxina botulínica en los músculos acordados.

Riesgos y efectos posibles: dolor, enrojecimiento o pequeños moretones en los puntos de aplicación; dolor de cabeza; asimetrías; caída transitoria del párpado o de la ceja; sensación de pesadez. El efecto aparece entre 3 y 14 días después y dura en promedio de 4 a 6 meses. No debo acostarme ni masajear la zona en las 4 horas siguientes ni hacer ejercicio intenso ese día. Está contraindicada en embarazo, lactancia y enfermedades neuromusculares.

${COMMON}` },
  { id: "bioestimulador", name: "Bioestimuladores (Sculptra, Radiesse, hilos, exosomas)", body: `Procedimiento: aplicación de bioestimuladores de colágeno en las zonas acordadas.

Riesgos y efectos posibles: hinchazón, moretones y sensibilidad por algunos días; nódulos o pápulas; asimetrías; infección; reacción alérgica. El resultado es progresivo, aparece en semanas y puede requerir varias sesiones. Debo seguir las indicaciones de masaje y cuidado que me entreguen.

${COMMON}` },
  { id: "piel", name: "Piel (peeling, mesoterapia, Rejuran, radiofrecuencia)", body: `Procedimiento: tratamiento de la piel indicado por la profesional.

Riesgos y efectos posibles: enrojecimiento, ardor, descamación, sensibilidad, pequeñas pápulas o moretones; manchas, sobre todo con exposición al sol; reactivación de herpes; reacción alérgica. Debo usar protector solar y evitar el sol según las indicaciones.

${COMMON}` },
  { id: "general", name: "General", body: `Procedimiento: el indicado más abajo.

Riesgos y efectos posibles: los que me explicó la profesional para este procedimiento.

${COMMON}` },
];

export const consentTemplate = (id: string) => CONSENT_TEMPLATES.find(t => t.id === id);
