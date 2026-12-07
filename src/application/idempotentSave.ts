import { conflict } from "../domain/errors.js";
import type { UniqueSave } from "../repositories/idempotent.js";

export function finishIdempotent<T>(saved: UniqueSave<T>, createdRow: T): { created: boolean; row: T } {
  if (saved.kind === "created") return { created: true, row: createdRow };
  if (saved.kind === "replay") return { created: false, row: saved.row };
  throw conflict("idempotency_conflict", "Idempotency key was already used with a different amount");
}
