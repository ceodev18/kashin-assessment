import type { Timed } from "../domain/types.js";

export function pageResult<T extends Timed>(rows: T[], limit: number): { items: T[]; nextCursor: { createdAt: string; id: string } | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? { createdAt: last.createdAt, id: last.id } : null,
  };
}
