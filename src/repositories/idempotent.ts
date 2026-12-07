import { isUniqueConstraint } from "../db/client.js";

export type UniqueSave<T> =
  | { kind: "created" }
  | { kind: "replay"; row: T }
  | { kind: "conflict"; row: T };

export function insertUnique<T>(insert: () => void, load: () => T | undefined, same: (row: T) => boolean): UniqueSave<T> {
  try {
    insert();
    return { kind: "created" };
  } catch (err) {
    if (!isUniqueConstraint(err)) throw err;
    const row = load();
    if (!row) throw err;
    return same(row) ? { kind: "replay", row } : { kind: "conflict", row };
  }
}
