export type IdempotencyDecision = "fresh" | "replay" | "conflict";

export function decideIdempotency(
  existingHash: string | null | undefined,
  nextHash: string,
): IdempotencyDecision {
  if (existingHash === undefined) return "fresh";
  if (existingHash === nextHash) return "replay";
  return "conflict";
}
