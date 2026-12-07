import type { Tx } from "../db/client.js";
import type { PaymentRow, PaymentStatus } from "../domain/types.js";
import { pageClause, type PageQuery } from "./page.js";
import { paymentFrom } from "./rows.js";

export function insertPayment(tx: Tx, row: PaymentRow): void {
  tx.prepare(
    `INSERT INTO payments (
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

export function getPayment(tx: Tx, id: string): PaymentRow | undefined {
  const row = tx.prepare("SELECT * FROM payments WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? paymentFrom(row) : undefined;
}

export function findPaymentByKey(tx: Tx, requirementId: string, key: string): PaymentRow | undefined {
  const row = tx
    .prepare("SELECT * FROM payments WHERE requirement_id = ? AND idempotency_key = ?")
    .get(requirementId, key) as Record<string, unknown> | undefined;
  return row ? paymentFrom(row) : undefined;
}

export function updatePaymentStatus(tx: Tx, id: string, status: PaymentStatus, updatedAt: string): void {
  tx.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(status, updatedAt, id);
}

export function listPaymentsForRequirement(tx: Tx, requirementId: string): PaymentRow[] {
  const rows = tx
    .prepare("SELECT * FROM payments WHERE requirement_id = ? ORDER BY created_at ASC, id ASC")
    .all(requirementId) as Record<string, unknown>[];
  return rows.map(paymentFrom);
}

export function countInFlightPayments(tx: Tx, requirementId: string): number {
  const row = tx
    .prepare(
      "SELECT COUNT(*) AS n FROM payments WHERE requirement_id = ? AND status IN ('created', 'processing')",
    )
    .get(requirementId) as { n: number };
  return Number(row.n);
}

export function listPayments(tx: Tx, query: PageQuery): PaymentRow[] {
  const page = pageClause(query.cursor);
  const rows = tx
    .prepare(
      `SELECT * FROM payments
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
  return rows.map(paymentFrom);
}
