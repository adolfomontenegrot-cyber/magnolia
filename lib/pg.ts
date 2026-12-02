import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient, type QueryResult } from "pg";

type Row = Record<string, unknown>;

const txStore = new AsyncLocalStorage<PoolClient>();
const g = globalThis as unknown as {
  __albarPgPool?: Pool;
  __albarPgInit?: Promise<void>;
};

export function databaseUrl(): string {
  const url = (process.env.DATABASE_URL || "").trim();
  if (!url) throw new Error("Falta DATABASE_URL en las variables de entorno (conecta PostgreSQL en Railway o .env.local).");
  return url;
}

export function pgPool(): Pool {
  if (g.__albarPgPool) return g.__albarPgPool;
  const url = databaseUrl();
  const isLocal = /@(localhost|127\.0\.0\.1|postgres)(:|\/)/.test(url) || url.includes("sslmode=disable") || url.includes(".railway.internal");
  g.__albarPgPool = new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30_000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  return g.__albarPgPool;
}

/** Convierte placeholders '?' de estilo SQLite a '$1, $2, ...' de PostgreSQL, respetando literales '...'. */
function toPgParams(sql: string): string {
  let out = "";
  let i = 0;
  let inStr = false;
  for (let p = 0; p < sql.length; p++) {
    const ch = sql[p];
    if (ch === "'") {
      out += ch;
      if (inStr && sql[p + 1] === "'") { out += "'"; p++; }
      else inStr = !inStr;
    } else if (ch === "?" && !inStr) {
      out += `$${++i}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function runner(): Pool | PoolClient {
  return txStore.getStore() || pgPool();
}

export async function pgQuery<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
  return runner().query<T>(toPgParams(sql), params);
}

export async function pgAll<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pgQuery<T>(sql, params)).rows;
}

export async function pgOne<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await pgQuery<T>(sql, params)).rows[0];
}

export async function pgRun(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
  const r = await pgQuery(sql, params);
  return { changes: r.rowCount ?? 0 };
}

export async function pgExec(sql: string): Promise<void> {
  await runner().query(sql);
}

/** Ejecuta fn dentro de una transacción PostgreSQL (reutiliza el mismo cliente si ya hay una activa). */
export async function pgTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const client = await pgPool().connect();
  try {
    await client.query("BEGIN");
    const res = await txStore.run(client, fn);
    await client.query("COMMIT");
    return res;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS treatments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, cat TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  specs TEXT NOT NULL DEFAULT '[]', price INTEGER NOT NULL, was INTEGER NOT NULL DEFAULT 0,
  from_price INTEGER NOT NULL DEFAULT 0, badge TEXT NOT NULL DEFAULT '', duration INTEGER NOT NULL DEFAULT 30,
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100, photo TEXT NOT NULL DEFAULT '',
  room TEXT NOT NULL DEFAULT 'sala'
);
ALTER TABLE treatments ADD COLUMN IF NOT EXISTS room TEXT NOT NULL DEFAULT 'sala';
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, treatment_id TEXT NOT NULL, treatment_name TEXT NOT NULL, price INTEGER NOT NULL,
  deposit INTEGER NOT NULL, duration INTEGER NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, payment_id TEXT NOT NULL DEFAULT '', payment_status TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'web', created_at TEXT NOT NULL, expires_at TEXT NOT NULL DEFAULT '',
  reminded_at TEXT NOT NULL DEFAULT '', professional_id TEXT NOT NULL DEFAULT '', professional_name TEXT NOT NULL DEFAULT '',
  notified_at TEXT NOT NULL DEFAULT '', tracking TEXT NOT NULL DEFAULT '{}', kind TEXT NOT NULL DEFAULT 'paciente',
  gcal_event_id TEXT NOT NULL DEFAULT '', patient_id TEXT NOT NULL DEFAULT '', rut TEXT NOT NULL DEFAULT '',
  pro_gcal_event_id TEXT NOT NULL DEFAULT '', room TEXT NOT NULL DEFAULT 'sala'
);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS rut TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pro_gcal_event_id TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS room TEXT NOT NULL DEFAULT 'sala';
CREATE INDEX IF NOT EXISTS bookings_date ON bookings(date);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  promos INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, professional_id TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS booking_push (
  booking_id TEXT NOT NULL, endpoint TEXT NOT NULL, PRIMARY KEY (booking_id, endpoint)
);
CREATE TABLE IF NOT EXISTS professionals (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', hours TEXT NOT NULL,
  closed_dates TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 100, calendar_id TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  fills_gaps INTEGER NOT NULL DEFAULT 0, protected_shift INTEGER NOT NULL DEFAULT 0,
  shifts_from_calendar INTEGER NOT NULL DEFAULT 0, photo TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '', google_refresh_token TEXT NOT NULL DEFAULT '', google_email TEXT NOT NULL DEFAULT ''
);
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS google_refresh_token TEXT NOT NULL DEFAULT '';
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS google_email TEXT NOT NULL DEFAULT '';
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS rut TEXT NOT NULL DEFAULT '';
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS rnpi TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS treatment_professionals (
  treatment_id TEXT NOT NULL, professional_id TEXT NOT NULL, PRIMARY KEY (treatment_id, professional_id)
);
CREATE TABLE IF NOT EXISTS calendar_busy (
  source TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL, title TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS calendar_busy_range ON calendar_busy(start, "end");
CREATE TABLE IF NOT EXISTS replacements (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL, from_professional_id TEXT NOT NULL, status TEXT NOT NULL,
  taken_by TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, resolved_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS replacement_offers (
  token TEXT PRIMARY KEY, replacement_id TEXT NOT NULL, professional_id TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '', answered_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS time_blocks (
  id TEXT PRIMARY KEY, professional_id TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL, gcal_event_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS time_blocks_date ON time_blocks(date);
CREATE TABLE IF NOT EXISTS data_migrations (id TEXT PRIMARY KEY, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY, ficha INTEGER NOT NULL UNIQUE, rut TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL, last_name1 TEXT NOT NULL DEFAULT '', last_name2 TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', phone_key TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  birthdate TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', comuna TEXT NOT NULL DEFAULT '',
  prevision TEXT NOT NULL DEFAULT '', emergency TEXT NOT NULL DEFAULT '', quick_note TEXT NOT NULL DEFAULT '',
  quick_token TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS patients_rut ON patients(rut);
CREATE INDEX IF NOT EXISTS patients_phone ON patients(phone_key);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, receipt INTEGER NOT NULL, patient_id TEXT NOT NULL, booking_id TEXT NOT NULL DEFAULT '',
  professional_id TEXT NOT NULL DEFAULT '', concept TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL,
  date TEXT NOT NULL, plan_id TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  voided_at TEXT NOT NULL DEFAULT '', voided_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS payments_date ON payments(date);
CREATE INDEX IF NOT EXISTS payments_patient ON payments(patient_id);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY, number INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, patient_id TEXT NOT NULL,
  date TEXT NOT NULL, valid_days INTEGER NOT NULL, items TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL, status TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT '', sent_by TEXT NOT NULL DEFAULT '', answered_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, treatment_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
  sessions INTEGER NOT NULL, price INTEGER NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  closed_at TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plan_sessions (
  id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, date TEXT NOT NULL, booking_id TEXT NOT NULL DEFAULT '',
  professional_id TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clinical_notes (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, booking_id TEXT NOT NULL DEFAULT '',
  professional_id TEXT NOT NULL, professional_name TEXT NOT NULL, text TEXT NOT NULL,
  amends TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_patient ON clinical_notes(patient_id);

CREATE TABLE IF NOT EXISTS clinical_access (
  at TEXT NOT NULL, user_id TEXT NOT NULL, user_name TEXT NOT NULL, patient_id TEXT NOT NULL, action TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS access_patient ON clinical_access(patient_id);

CREATE TABLE IF NOT EXISTS clinical_forms (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, booking_id TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, data TEXT NOT NULL,
  professional_id TEXT NOT NULL, professional_name TEXT NOT NULL, created_at TEXT NOT NULL, template TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS forms_patient ON clinical_forms(patient_id);

CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, template TEXT NOT NULL, procedure TEXT NOT NULL, body TEXT NOT NULL,
  photo_clinical INTEGER NOT NULL, photo_marketing INTEGER NOT NULL, signer_name TEXT NOT NULL, signer_rut TEXT NOT NULL DEFAULT '',
  patient_signature TEXT NOT NULL, professional_signature TEXT NOT NULL DEFAULT '',
  professional_id TEXT NOT NULL, professional_name TEXT NOT NULL, created_at TEXT NOT NULL
);
ALTER TABLE consents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'FIRMADO';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS document_code TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signed_content_snapshot TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS content_sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS pdf_sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signer_ip TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signer_user_agent TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signer_email TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS otp_sent_at TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS otp_verified_at TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS otp_email_message_id TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS pdf_storage_key TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS pdf_url TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS pdf_bytes BYTEA;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS patient_copy_sent_at TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS patient_copy_message_id TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS professional_title TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS professional_rut TEXT NOT NULL DEFAULT '';
ALTER TABLE consents ADD COLUMN IF NOT EXISTS professional_rnpi TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS consents_patient ON consents(patient_id);
CREATE UNIQUE INDEX IF NOT EXISTS consents_document_code ON consents(document_code) WHERE document_code <> '';

CREATE TABLE IF NOT EXISTS consent_counters (
  year INTEGER PRIMARY KEY,
  seq INTEGER NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION prevent_signed_consent_mutation() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'FIRMADO' THEN
      RAISE EXCEPTION 'Un consentimiento FIRMADO es inmutable y no puede eliminarse.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'FIRMADO' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
      OR NEW.template IS DISTINCT FROM OLD.template
      OR NEW.procedure IS DISTINCT FROM OLD.procedure
      OR NEW.body IS DISTINCT FROM OLD.body
      OR NEW.photo_clinical IS DISTINCT FROM OLD.photo_clinical
      OR NEW.photo_marketing IS DISTINCT FROM OLD.photo_marketing
      OR NEW.signer_name IS DISTINCT FROM OLD.signer_name
      OR NEW.signer_rut IS DISTINCT FROM OLD.signer_rut
      OR NEW.patient_signature IS DISTINCT FROM OLD.patient_signature
      OR NEW.professional_signature IS DISTINCT FROM OLD.professional_signature
      OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
      OR NEW.professional_name IS DISTINCT FROM OLD.professional_name
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.document_code IS DISTINCT FROM OLD.document_code
      OR NEW.signed_content_snapshot IS DISTINCT FROM OLD.signed_content_snapshot
      OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
      OR NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256
      OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
      OR NEW.signer_ip IS DISTINCT FROM OLD.signer_ip
      OR NEW.signer_user_agent IS DISTINCT FROM OLD.signer_user_agent
      OR NEW.signer_email IS DISTINCT FROM OLD.signer_email
      OR NEW.otp_sent_at IS DISTINCT FROM OLD.otp_sent_at
      OR NEW.otp_verified_at IS DISTINCT FROM OLD.otp_verified_at
      OR NEW.otp_email_message_id IS DISTINCT FROM OLD.otp_email_message_id
      OR NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key
      OR NEW.pdf_url IS DISTINCT FROM OLD.pdf_url
      OR NEW.pdf_bytes IS DISTINCT FROM OLD.pdf_bytes THEN
      RAISE EXCEPTION 'Un consentimiento FIRMADO es inmutable y no puede modificarse.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_consents_immutable ON consents;
CREATE TRIGGER trg_consents_immutable
  BEFORE UPDATE OR DELETE ON consents
  FOR EACH ROW EXECUTE FUNCTION prevent_signed_consent_mutation();

CREATE TABLE IF NOT EXISTS clinical_photos (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, file TEXT NOT NULL, taken_on TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT NOT NULL DEFAULT '', deleted_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS photos_patient ON clinical_photos(patient_id);

CREATE TABLE IF NOT EXISTS remote_requests (
  token TEXT PRIMARY KEY, patient_id TEXT NOT NULL, kind TEXT NOT NULL, template TEXT NOT NULL DEFAULT '', procedure TEXT NOT NULL DEFAULT '',
  professional_id TEXT NOT NULL, professional_name TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT '', result_id TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', verify_code TEXT NOT NULL DEFAULT '',
  document_code TEXT NOT NULL DEFAULT '', otp_sent_at TEXT NOT NULL DEFAULT '', otp_email_message_id TEXT NOT NULL DEFAULT ''
);
ALTER TABLE remote_requests ADD COLUMN IF NOT EXISTS body TEXT NOT NULL DEFAULT '';
ALTER TABLE remote_requests ADD COLUMN IF NOT EXISTS verify_code TEXT NOT NULL DEFAULT '';
ALTER TABLE remote_requests ADD COLUMN IF NOT EXISTS document_code TEXT NOT NULL DEFAULT '';
ALTER TABLE remote_requests ADD COLUMN IF NOT EXISTS otp_sent_at TEXT NOT NULL DEFAULT '';
ALTER TABLE remote_requests ADD COLUMN IF NOT EXISTS otp_email_message_id TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS control_reminders (form_id TEXT PRIMARY KEY, sent_at TEXT NOT NULL, channel TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS patient_otps (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  used_at BIGINT NOT NULL DEFAULT 0, created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_patient_otps_patient ON patient_otps(patient_id, created_at);

CREATE TABLE IF NOT EXISTS custom_templates (
  kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (kind, id)
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0, min_stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL, lot TEXT NOT NULL, expires TEXT NOT NULL DEFAULT '',
  received_on TEXT NOT NULL, supplier TEXT NOT NULL DEFAULT '', unit_cost INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lots_code ON lots(lot);
CREATE TABLE IF NOT EXISTS stock_moves (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL, lot_id TEXT NOT NULL DEFAULT '', qty DOUBLE PRECISION NOT NULL,
  reason TEXT NOT NULL, patient_id TEXT NOT NULL DEFAULT '', form_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL, date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS moves_lot ON stock_moves(lot_id);
CREATE INDEX IF NOT EXISTS moves_date ON stock_moves(date);
CREATE TABLE IF NOT EXISTS recipes (
  treatment_id TEXT NOT NULL, product_id TEXT NOT NULL, qty DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (treatment_id, product_id)
);
CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY, percent INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  max_uses INTEGER NOT NULL DEFAULT 0, uses INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shift_requests (
  token TEXT PRIMARY KEY, booking_id TEXT NOT NULL, owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL, requester_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente', created_at TEXT NOT NULL, answered_at TEXT NOT NULL DEFAULT ''
);
`;

const SQLITE_TABLES = [
  "treatments", "settings", "bookings", "push_subscriptions", "booking_push", "professionals",
  "treatment_professionals", "calendar_busy", "replacements", "replacement_offers", "time_blocks", "data_migrations",
  "patients", "payments", "quotes", "plans", "plan_sessions", "clinical_notes", "clinical_access",
  "clinical_forms", "consents", "clinical_photos", "remote_requests", "control_reminders",
  "patient_otps", "custom_templates", "products", "lots", "stock_moves", "recipes",
] as const;

const quoteIdent = (c: string) => `"${c.replace(/"/g, '""')}"`;

/** Si Postgres arranca vacío y existe un SQLite anterior (ej. /data/albar.db), copia todos los datos una sola vez. */
async function autoMigrateSqliteIfPresent(): Promise<void> {
  if (process.env.SKIP_SQLITE_MIGRATION === "1") return;
  const already = await pgOne("SELECT 1 FROM data_migrations WHERE id = 'sqlite-to-pg-v1'");
  if (already) return;
  const hasTreatments = Number((await pgOne("SELECT COUNT(*) AS n FROM treatments"))?.n ?? 0) > 0;
  const hasPatients = Number((await pgOne("SELECT COUNT(*) AS n FROM patients"))?.n ?? 0) > 0;
  if (hasTreatments || hasPatients) return;

  const sqlitePath = process.env.DATABASE_FILE || path.join(process.cwd(), "data", "albar.db");
  if (!fs.existsSync(sqlitePath)) return;

  try {
    const { DatabaseSync } = await import("node:sqlite");
    const sq = new DatabaseSync(sqlitePath, { readOnly: true });
    let totalCopied = 0;
    try {
      const existingTables = new Set(
        (sq.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Row[]).map(r => String(r.name)),
      );
      await pgTransaction(async () => {
        for (const table of SQLITE_TABLES) {
          if (!existingTables.has(table)) continue;
          const rows = sq.prepare(`SELECT * FROM ${table}`).all() as Row[];
          if (!rows.length) continue;
          const pgCols = new Set(
            (await pgAll<{ column_name: string }>(
              "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ?",
              [table],
            )).map(r => r.column_name),
          );
          const cols = Object.keys(rows[0]).filter(c => pgCols.has(c));
          if (!cols.length) continue;
          const colList = cols.map(quoteIdent).join(", ");
          const placeholders = cols.map(() => "?").join(", ");
          const sql = `INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
          for (const row of rows) {
            await pgRun(sql, cols.map(c => row[c] ?? null));
            totalCopied++;
          }
        }
        await pgRun("INSERT INTO data_migrations (id, at) VALUES (?, ?) ON CONFLICT DO NOTHING", ["sqlite-to-pg-v1", new Date().toISOString()]);
      });
      console.info(`[albar-pg] Migración automática desde SQLite (${sqlitePath}) completada: ${totalCopied} filas copiadas.`);
    } finally {
      sq.close();
    }
  } catch (e) {
    console.error("[albar-pg] Error en migración automática desde SQLite:", (e as Error).message);
  }
}

export async function ensurePgSchema(seedFn: () => Promise<void>): Promise<void> {
  if (!g.__albarPgInit) {
    g.__albarPgInit = (async () => {
      await pgExec(SCHEMA_SQL);
      await autoMigrateSqliteIfPresent();
      await seedFn();
    })().catch(e => {
      g.__albarPgInit = undefined;
      throw e;
    });
  }
  await g.__albarPgInit;
}
