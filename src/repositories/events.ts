import type { Tx } from "../db/client.js";
import type { DomainEventRow } from "../domain/types.js";
import { eventFrom } from "./rows.js";

export function insertEvent(tx: Tx, row: DomainEventRow): void {
  tx.prepare(
    `INSERT INTO domain_events (id, aggregate_type, aggregate_id, type, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(row.id, row.aggregateType, row.aggregateId, row.type, row.payloadJson, row.createdAt);
}

export function listEvents(tx: Tx, aggregateType: string, aggregateId: string): DomainEventRow[] {
  const rows = tx
    .prepare(
      `SELECT * FROM domain_events
       WHERE aggregate_type = ? AND aggregate_id = ?
       ORDER BY created_at ASC, id ASC`,
    )
    .all(aggregateType, aggregateId) as Record<string, unknown>[];
  return rows.map(eventFrom);
}
