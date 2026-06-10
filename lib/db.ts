import Database from "better-sqlite3";
import path from "node:path";

// ── Singleton DB connection ────────────────────────────────────────────────────

const DB_PATH =
  process.env.TOKEN_TRACKER_DB_PATH ||
  path.resolve(process.cwd(), "token-tracker.db");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;

  _db = new Database(DB_PATH);
  _db.pragma("journal_mode = WAL");
  _db.pragma("busy_timeout = 5000");
  _db.pragma("foreign_keys = ON");

  _db.exec(`
    CREATE TABLE IF NOT EXISTS token_calls (
      id               TEXT    PRIMARY KEY,
      timestamp        INTEGER NOT NULL,
      source           TEXT    NOT NULL DEFAULT 'unknown',
      model            TEXT    NOT NULL DEFAULT 'unknown',
      endpoint         TEXT,
      input_tokens     INTEGER NOT NULL DEFAULT 0,
      cached_input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens    INTEGER NOT NULL DEFAULT 0,
      reasoning_output_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens     INTEGER NOT NULL DEFAULT 0,
      latency_ms       INTEGER NOT NULL DEFAULT 0,
      estimated_cost   REAL    NOT NULL DEFAULT 0,
      message_count    INTEGER,
      step_label       TEXT,
      ingested_at      INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_token_calls_timestamp
      ON token_calls(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_token_calls_source
      ON token_calls(source, timestamp DESC);
  `);

  return _db;
}
