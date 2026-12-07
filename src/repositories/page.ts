export type PageQuery = {
  status: string | null;
  requirementId: string | null;
  customerReference: string | null;
  cursor: { createdAt: string; id: string } | null;
  limit: number;
};

export function pageClause(cursor: PageQuery["cursor"]): { sql: string; params: (string | null)[] } {
  if (!cursor) return { sql: "1 = 1", params: [] };
  return {
    sql: "(created_at > ? OR (created_at = ? AND id > ?))",
    params: [cursor.createdAt, cursor.createdAt, cursor.id],
  };
}
