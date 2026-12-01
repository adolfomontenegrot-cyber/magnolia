"use client";
import { useState } from "react";
import { importPatientsAction } from "@/app/panel/records-actions";

type Row = Record<string, string>;
const FIELDS: [string, string][] = [
  ["firstName", "Nombre"], ["lastName1", "Primer apellido"], ["lastName2", "Segundo apellido"], ["rut", "RUT"], ["phone", "Teléfono"],
  ["email", "Correo"], ["birthdate", "Nacimiento"], ["gender", "Género"], ["address", "Dirección"], ["comuna", "Comuna"], ["prevision", "Previsión"],
];
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** A qué dato corresponde cada columna, según su título. */
function guess(header: string): string {
  const h = norm(header);
  if (/nombre completo|^paciente$|^cliente$/.test(h)) return "fullName";
  if (/segundo apellido|apellido materno/.test(h)) return "lastName2";
  if (/primer apellido|apellido paterno/.test(h)) return "lastName1";
  if (/^apellidos?$/.test(h)) return "lastNames";
  if (/^nombres?$|first name|^nombre /.test(h)) return "firstName";
  if (/^rut|^run$|documento|^dni|identificacion/.test(h)) return "rut";
  if (/telefono|celular|movil|fono|whatsapp|phone/.test(h)) return "phone";
  if (/correo|e ?mail|^mail/.test(h)) return "email";
  if (/nacimiento|cumpleanos|birth/.test(h)) return "birthdate";
  if (/genero|sexo/.test(h)) return "gender";
  if (/direccion|domicilio/.test(h)) return "address";
  if (/comuna|ciudad/.test(h)) return "comuna";
  if (/prevision|isapre|fonasa/.test(h)) return "prevision";
  return "";
}

function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/)[0] || "";
  const sep = [";", "\t", ","].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x.trim())) rows.push(row);
  return rows;
}

function toDate(v: string): string {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
function toGender(v: string): string {
  const s = norm(v);
  if (/^(f|fem|femenino|mujer)/.test(s)) return "Femenino";
  if (/^(m|masc|masculino|hombre)/.test(s)) return "Masculino";
  return s ? "Otro" : "";
}
function splitWords(full: string): [string, string, string] {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return [w[0] || "", "", ""];
  if (w.length === 2) return [w[0], w[1], ""];
  return [w.slice(0, -2).join(" "), w[w.length - 2], w[w.length - 1]];
}

function toRows(table: string[][]): { rows: Row[]; mapped: string[] } {
  const [head, ...body] = table;
  const map = head.map(guess);
  const rows = body.map(cells => {
    const r: Row = {};
    map.forEach((k, i) => {
      const v = (cells[i] || "").trim();
      if (!k || !v) return;
      if (k === "fullName") { const [a, b, c] = splitWords(v); r.firstName ||= a; r.lastName1 ||= b; r.lastName2 ||= c; }
      else if (k === "lastNames") { const w = v.split(/\s+/); r.lastName1 ||= w[0] || ""; r.lastName2 ||= w.slice(1).join(" "); }
      else if (k === "birthdate") r.birthdate = toDate(v);
      else if (k === "gender") r.gender = toGender(v);
      else r[k] ||= v;
    });
    return r;
  }).filter(r => r.firstName);
  return { rows, mapped: head.map((h, i) => `${h} → ${map[i] ? (FIELDS.find(f => f[0] === map[i])?.[1] || (map[i] === "fullName" ? "Nombre completo" : "Apellidos")) : "no se usa"}`) };
}

async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf = new TextDecoder("utf-8").decode(buf);
  return utf.includes("�") ? new TextDecoder("windows-1252").decode(buf) : utf; // Excel en español suele guardar en Windows-1252
}

export default function PatientImport() {
  const [data, setData] = useState<{ rows: Row[]; mapped: string[] } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (file?: File) => {
    setMsg(""); setData(null);
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) { setMsg("Ese es un archivo de Excel. En Excel elige Archivo → Guardar como → CSV, y sube ese archivo."); return; }
    const table = parseCsv(await readText(file));
    if (table.length < 2) { setMsg("El archivo no tiene filas."); return; }
    const d = toRows(table);
    if (!d.rows.length) { setMsg("No encontramos la columna del nombre. Revisa que la primera fila tenga los títulos (Nombre, Apellido, RUT, Teléfono…)."); return; }
    setData(d);
  };

  const run = async () => {
    if (!data) return;
    setBusy(true);
    let created = 0, duplicates = 0, invalid = 0;
    for (let i = 0; i < data.rows.length; i += 500) {
      setMsg(`Cargando ${Math.min(i + 500, data.rows.length)} de ${data.rows.length}…`);
      const r = await importPatientsAction(data.rows.slice(i, i + 500));
      if (r.error) { setMsg(r.error); setBusy(false); return; }
      created += r.created || 0; duplicates += r.duplicates || 0; invalid += r.invalid || 0;
    }
    setBusy(false); setData(null);
    setMsg(`Listo: ${created} ${created === 1 ? "paciente nuevo" : "pacientes nuevos"}.${duplicates ? ` ${duplicates} ${duplicates === 1 ? "ya existía" : "ya existían"} y no se ${duplicates === 1 ? "duplicó" : "duplicaron"}.` : ""}${invalid ? ` ${invalid} filas sin nombre se saltaron.` : ""}`);
  };

  return (
    <section className="panel-box" style={{ display: "grid", gap: 14 }}>
      <label className="btn btn-primary" style={{ justifySelf: "start", cursor: "pointer" }}>
        Elegir archivo CSV
        <input type="file" accept=".csv,.txt,.xls,.xlsx,text/csv" hidden onChange={e => { load(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {data && (
        <>
          <div><b>{data.rows.length} pacientes en el archivo.</b> Columnas reconocidas:
            <ul style={{ margin: "6px 0", fontSize: 13 }}>{data.mapped.map(m => <li key={m}>{m}</li>)}</ul>
          </div>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 640 }}>
            <thead><tr>{FIELDS.slice(0, 7).map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>{data.rows.slice(0, 8).map((r, i) => <tr key={i}>{FIELDS.slice(0, 7).map(([k]) => <td key={k}>{r[k] || "—"}</td>)}</tr>)}</tbody>
          </table></div>
          <small className="muted">Se muestran los primeros 8. Revisa que los datos estén en la columna correcta antes de cargar.</small>
          <button className="btn btn-primary" style={{ justifySelf: "start" }} disabled={busy} onClick={run}>Cargar {data.rows.length} pacientes</button>
        </>
      )}
      {msg && <p className="msg ok" role="status">{msg}</p>}
    </section>
  );
}
