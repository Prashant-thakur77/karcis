import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type DB = DatabaseSync;

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS scans (
      hash TEXT PRIMARY KEY,
      point_id TEXT NOT NULL,
      attendant TEXT NOT NULL,
      vehicle_class TEXT NOT NULL,
      tariff INTEGER NOT NULL,
      attendant_amount INTEGER NOT NULL,
      fees_json TEXT NOT NULL,
      hops_json TEXT NOT NULL,
      split_version INTEGER NOT NULL,
      invoice TEXT NOT NULL,
      max_fee_amount INTEGER NOT NULL,
      max_fee_rate INTEGER NOT NULL,
      quota_met INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (
      hash TEXT PRIMARY KEY REFERENCES scans(hash),
      payer TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      started_at INTEGER,
      paid_at INTEGER,
      scan_to_paid_ms INTEGER,
      deltas_json TEXT,
      exact INTEGER,
      route_json TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS splits (
      version INTEGER PRIMARY KEY AUTOINCREMENT,
      city INTEGER NOT NULL,
      attendant INTEGER NOT NULL,
      supervisor INTEGER NOT NULL,
      effective_at INTEGER NOT NULL,
      applied_at INTEGER,
      propagated_json TEXT,
      first_payment_hash TEXT,
      first_payment_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fee_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id TEXT NOT NULL,
      rate INTEGER NOT NULL,
      reason TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quotas (
      attendant TEXT PRIMARY KEY,
      deposit INTEGER NOT NULL,
      enabled INTEGER NOT NULL,
      day TEXT NOT NULL,
      collected INTEGER NOT NULL DEFAULT 0,
      met_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS transfers (
      hash TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      from_role TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      created_at INTEGER NOT NULL,
      done_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS topups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      motorist TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_hash TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL,
      note TEXT,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      resolution_json TEXT
    );
  `);
  // Columns added after the first release; ignore the error when they already exist.
  for (const sql of ['ALTER TABLE disputes ADD COLUMN attendant_reply TEXT', 'ALTER TABLE disputes ADD COLUMN replied_at INTEGER', 'ALTER TABLE transfers ADD COLUMN ref TEXT']) {
    try {
      db.exec(sql);
    } catch {
      /* already there */
    }
  }
  return db;
}
