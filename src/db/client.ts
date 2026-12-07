import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { databaseBusy } from "../domain/errors.js";
import { SCHEMA } from "./schema.js";

export type Tx = DatabaseSync;

const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;
const SQLITE_CONSTRAINT_UNIQUE = 2067;

export function isBusyError(err: unknown): boolean {
  if (typeof err !== "object" || err === null || !("errcode" in err)) return false;
  const code = (err as { errcode?: number }).errcode;
  return code === SQLITE_BUSY || code === SQLITE_LOCKED;
}

export function isUniqueConstraint(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const coded = err as { errcode?: number; message?: string };
  if (coded.errcode === SQLITE_CONSTRAINT_UNIQUE) return true;
  return typeof coded.message === "string" && coded.message.includes("UNIQUE constraint failed");
}

export function openDatabase(path: string, options?: { busyTimeoutMs?: number }): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const busyTimeoutMs = options?.busyTimeoutMs ?? 5000;
  const db = new DatabaseSync(path, { timeout: busyTimeoutMs });
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`PRAGMA busy_timeout = ${Number(busyTimeoutMs)}`);
  db.exec(SCHEMA);
  return db;
}

export function withReadTransaction<T>(db: DatabaseSync, fn: (tx: Tx) => T): T {
  db.exec("BEGIN");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    rollback(db);
    throw err;
  }
}

export function withImmediateTransaction<T>(db: DatabaseSync, fn: (tx: Tx) => T, maxAttempts = 3): T {
  // Retry outside the transaction. A business 409 must not be retried.
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      db.exec("BEGIN IMMEDIATE");
    } catch (err) {
      if (isBusyError(err) && attempt < maxAttempts) continue;
      if (isBusyError(err)) throw databaseBusy();
      throw err;
    }
    try {
      const result = fn(db);
      db.exec("COMMIT");
      return result;
    } catch (err) {
      rollback(db);
      if (isBusyError(err) && attempt < maxAttempts) continue;
      if (isBusyError(err)) throw databaseBusy();
      throw err;
    }
  }
  throw databaseBusy();
}

function rollback(db: DatabaseSync): void {
  try {
    db.exec("ROLLBACK");
  } catch {
    // The transaction is already closed.
  }
}
