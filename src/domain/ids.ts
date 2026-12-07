import { randomUUID } from "node:crypto";

const prefixes = ["req", "pay", "rfd", "alc", "evt"] as const;
export type IdPrefix = (typeof prefixes)[number];

export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomUUID()}`;
}
