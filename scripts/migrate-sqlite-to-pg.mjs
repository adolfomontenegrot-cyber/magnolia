#!/usr/bin/env node
/**
 * Script CLI para copiar manualmente todos los datos desde SQLite (DATABASE_FILE o data/albar.db)
 * hacia PostgreSQL (DATABASE_URL). Idempotente: usa ON CONFLICT DO NOTHING.
 *
 * Uso:
 *   DATABASE_URL="postgres://..." DATABASE_FILE="/data/albar.db" node scripts/migrate-sqlite-to-pg.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

const { Pool } = pg;

const url = (process.env.DATABASE_URL || "").trim();
if (!url) {
  console.error("Error: falta DATABASE_URL en las variables de entorno.");
  process.exit(1);
}

const sqlitePath = process.env.DATABASE_FILE || path.join(process.cwd(), "data", "albar.db");
if (!fs.existsSync(sqlitePath)) {
  console.error(`Error: no se encontró el archivo SQLite en ${sqlitePath}`);
  process.exit(1);
}

const TABLES = [
  "treatments", "settings", "bookings", "push_subscriptions", "booking_push", "professionals",
  "treatment_professionals", "calendar_busy", "replacements", "replacement_offers", "time_blocks", "data_migrations",
  "patients", "payments", "quotes", "plans", "plan_sessions", "clinical_notes", "clinical_access",
  "clinical_forms", "consents", "clinical_photos", "remote_requests", "control_reminders",
  "patient_otps", "custom_templates", "products", "lots", "stock_moves", "recipes",
];

const quoteIdent = c => `"${c.replace(/"/g, '""')}"`;

const isLocal = /@(localhost|127\.0\.0\.1|postgres)(:|\/)/.test(url) || url.includes("sslmode=disable") || url.includes(".railway.internal");
const pool = new Pool({ connectionString: url, ssl: isLocal ? false : { rejectUnauthorized: false } });
const sq = new DatabaseSync(sqlitePath, { readOnly: true });

try {
  const existing = new Set(sq.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => String(r.name)));
  const client = await pool.connect();
  let total = 0;
  try {
    await client.query("BEGIN");
    for (const table of TABLES) {
      if (!existing.has(table)) continue;
      const rows = sq.prepare(`SELECT * FROM ${table}`).all();
      if (!rows.length) continue;
      const { rows: colRows } = await client.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [table],
      );
      const pgCols = new Set(colRows.map(r => r.column_name));
      const cols = Object.keys(rows[0]).filter(c => pgCols.has(c));
      if (!cols.length) continue;
      const colList = cols.map(quoteIdent).join(", ");
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
      const sql = `INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
      let copied = 0;
      for (const row of rows) {
        const r = await client.query(sql, cols.map(c => row[c] ?? null));
        copied += r.rowCount ?? 0;
      }
      total += copied;
      console.log(`  ${table}: ${copied} / ${rows.length} filas copiadas`);
    }
    await client.query(
      "INSERT INTO data_migrations (id, at) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      ["sqlite-to-pg-v1", new Date().toISOString()],
    );
    await client.query("COMMIT");
    console.log(`\nListo: ${total} filas nuevas copiadas a PostgreSQL.`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
} finally {
  sq.close();
  await pool.end();
}
