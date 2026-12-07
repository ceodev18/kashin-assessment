import type { Tx } from "../db/client.js";
import type { RequirementRow, RequirementStatus } from "../domain/types.js";
import { pageClause, type PageQuery } from "./page.js";
import { requirementFrom } from "./rows.js";

export function insertRequirement(tx: Tx, row: RequirementRow): void {
  tx.prepare(
    `INSERT INTO requirements (id, customer_reference, currency, amount_minor, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(row.id, row.customerReference, row.currency, row.amountMinor, row.status, row.createdAt, row.updatedAt);
}

export function getRequirement(tx: Tx, id: string): RequirementRow | undefined {
  const row = tx.prepare("SELECT * FROM requirements WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? requirementFrom(row) : undefined;
}

export function updateRequirementAmount(tx: Tx, id: string, amountMinor: number, updatedAt: string): void {
  tx.prepare("UPDATE requirements SET amount_minor = ?, updated_at = ? WHERE id = ?").run(amountMinor, updatedAt, id);
}

export function updateRequirementStatus(tx: Tx, id: string, status: RequirementStatus, updatedAt: string): void {
  tx.prepare("UPDATE requirements SET status = ?, updated_at = ? WHERE id = ?").run(status, updatedAt, id);
}

export function listRequirements(tx: Tx, query: PageQuery): RequirementRow[] {
  const page = pageClause(query.cursor);
  const rows = tx
    .prepare(
      `SELECT * FROM requirements
       WHERE (? IS NULL OR status = ?)
         AND (? IS NULL OR customer_reference = ?)
         AND ${page.sql}
       ORDER BY created_at ASC, id ASC
       LIMIT ?`,
    )
    .all(query.status, query.status, query.customerReference, query.customerReference, ...page.params, query.limit) as Record<
    string,
    unknown
  >[];
  return rows.map(requirementFrom);
}
