import { z } from "zod";
import { validation } from "../domain/errors.js";
import { assertCurrency, assertCustomerReference, assertIdempotencyKey } from "../domain/money.js";
import type { Cursor } from "../application/requirements.js";

export const amountSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const currencyField = z.string().regex(/^[A-Z]{3}$/).transform((value) => assertCurrency(value));
export const customerField = z.string().min(1).max(128).transform((value) => assertCustomerReference(value));

export const createRequirementSchema = z
  .object({
    customerReference: customerField,
    currency: currencyField,
    amountMinor: amountSchema,
  })
  .strict();

export const patchRequirementSchema = z.object({ amountMinor: amountSchema }).strict();
export const createMoneySchema = z.object({ amountMinor: amountSchema }).strict();

const requirementStatus = z.enum(["open", "closed"]);
const paymentStatus = z.enum(["created", "processing", "succeeded", "failed"]);
const refundStatus = z.enum(["pending", "completed", "cancelled"]);

export function parseLimit(raw: unknown): number {
  if (raw === undefined) return 20;
  if (typeof raw !== "string" || !/^[0-9]+$/.test(raw)) throw validation("limit must be an integer from 1 to 100");
  const value = Number(raw);
  if (value < 1 || value > 100) throw validation("limit must be an integer from 1 to 100");
  return value;
}

export function parseCursor(raw: unknown): Cursor {
  if (raw === undefined) return null;
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) throw validation("Invalid cursor");
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string" || parsed.createdAt.length === 0 || parsed.id.length === 0) {
      throw new Error("bad cursor");
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch (err) {
    if (err instanceof z.ZodError) throw err;
    throw validation("Invalid cursor");
  }
}

export function encodeCursor(cursor: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function oneQuery(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw validation(`${name} must be a single value`);
  return value;
}

export function optionalEnum<T extends [string, ...string[]]>(value: string | undefined, schema: z.ZodEnum<T>, name: string): z.infer<typeof schema> | null {
  if (value === undefined) return null;
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw validation(`${name} is invalid`);
  return parsed.data;
}

export function idempotencyKey(header: unknown): string | undefined {
  if (header === undefined) return undefined;
  if (typeof header !== "string") throw validation("Idempotency-Key must be a single value");
  return assertIdempotencyKey(header);
}

export const requirementStatusSchema = requirementStatus;
export const paymentStatusSchema = paymentStatus;
export const refundStatusSchema = refundStatus;
