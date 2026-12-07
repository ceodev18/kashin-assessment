import type { Tx } from "../db/client.js";
import type { RefundRow, RefundStatus } from "../domain/types.js";
import { pageClause, type PageQuery } from "./page.js";
import { refundFrom } from "./rows.js";

export function insertRefund(tx: Tx, row: RefundRow): void {
  tx.prepare(
    `INSERT INTO refunds (
      id, requirement_id, amount_minor, currency, status, idempotency_key, request_hash, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.requirementId,
    row.amountMinor,
    row.currency,
    row.status,
    row.idempotencyKey,
    row.requestHash,
    row.createdAt,
    row.updatedAt,
  );
}

export function getRefund(tx: Tx, id: string): RefundRow | undefined {
  const row = tx.prepare("SELECT * FROM refunds WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? refundFrom(row) : undefined;
}

export function findRefundByKey(tx: Tx, requirementId: string, key: string): RefundRow | undefined {
  const row = tx
    .prepare("SELECT * FROM refunds WHERE requirement_id = ? AND idempotency_key = ?")
    .get(requirementId, key) as Record<string, unknown> | undefined;
  return row ? refundFrom(row) : undefined;
}

export function updateRefundStatus(tx: Tx, id: string, status: RefundStatus, updatedAt: string): void {
  tx.prepare("UPDATE refunds SET status = ?, updated_at = ? WHERE id = ?").run(status, updatedAt, id);
}

export function listRefundsForRequirement(tx: Tx, requirementId: string): RefundRow[] {
  const rows = tx
    .prepare("SELECT * FROM refunds WHERE requirement_id = ? ORDER BY created_at ASC, id ASC")
    .all(requirementId) as Record<string, unknown>[];
  return rows.map(refundFrom);
}

export function listRefunds(tx: Tx, query: PageQuery): RefundRow[] {
  const page = pageClause(query.cursor);
  const rows = tx
    .prepare(
      `SELECT * FROM refunds
       WHERE (? IS NULL OR status = ?)
         AND (? IS NULL OR requirement_id = ?)
         AND ${page.sql}
       ORDER BY created_at ASC, id ASC
       LIMIT ?`,
    )
    .all(query.status, query.status, query.requirementId, query.requirementId, ...page.params, query.limit) as Record<
    string,
    unknown
  >[];
  return rows.map(refundFrom);
}
