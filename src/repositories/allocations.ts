import type { Tx } from "../db/client.js";
import type { AllocationRow } from "../domain/types.js";
import { allocationFrom } from "./rows.js";

export function insertAllocation(tx: Tx, row: AllocationRow): void {
  tx.prepare("INSERT INTO refund_allocations (id, refund_id, payment_id, amount_minor) VALUES (?, ?, ?, ?)").run(
    row.id,
    row.refundId,
    row.paymentId,
    row.amountMinor,
  );
}

export function listAllocationsForRequirement(tx: Tx, requirementId: string): AllocationRow[] {
  const rows = tx
    .prepare(
      `SELECT a.* FROM refund_allocations a
       JOIN refunds r ON r.id = a.refund_id
       JOIN payments p ON p.id = a.payment_id
       WHERE r.requirement_id = ?
       ORDER BY p.created_at ASC, p.id ASC, a.id ASC`,
    )
    .all(requirementId) as Record<string, unknown>[];
  return rows.map(allocationFrom);
}

export function listAllocationsForRefund(tx: Tx, refundId: string): AllocationRow[] {
  const rows = tx
    .prepare(
      `SELECT a.* FROM refund_allocations a
       JOIN payments p ON p.id = a.payment_id
       WHERE a.refund_id = ?
       ORDER BY p.created_at ASC, p.id ASC, a.id ASC`,
    )
    .all(refundId) as Record<string, unknown>[];
  return rows.map(allocationFrom);
}
