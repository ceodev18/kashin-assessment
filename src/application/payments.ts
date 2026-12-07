import type { DatabaseSync } from "node:sqlite";
import { withImmediateTransaction, withReadTransaction } from "../db/client.js";
import { conflict, notFound } from "../domain/errors.js";
import { decideIdempotency } from "../domain/idempotency.js";
import { newId } from "../domain/ids.js";
import { assertAmountMinor, assertIdempotencyKey, requestHash } from "../domain/money.js";
import { paymentMove } from "../domain/transitions.js";
import type { PaymentRow, PaymentStatus } from "../domain/types.js";
import { finishIdempotent } from "./idempotentSave.js";
import { insertUnique } from "../repositories/idempotent.js";
import {
  findPaymentByKey,
  getPayment,
  insertPayment,
  listPayments,
  updatePaymentStatus,
} from "../repositories/payments.js";
import { record } from "./events.js";
import { pageResult } from "./page.js";
import type { Cursor } from "./requirements.js";
import { loadSnapshot } from "./snapshot.js";
import { paymentJson, type PaymentJson } from "./views.js";

export function createPayment(
  db: DatabaseSync,
  input: { requirementId: string; amountMinor: number; idempotencyKey?: string },
): { created: boolean; payment: PaymentJson } {
  const amountMinor = assertAmountMinor(input.amountMinor);
  const idempotencyKey = input.idempotencyKey === undefined ? undefined : assertIdempotencyKey(input.idempotencyKey);
  const hash = requestHash(amountMinor);
  return withImmediateTransaction(db, (tx) => {
    const snap = loadSnapshot(tx, input.requirementId);
    if (idempotencyKey) {
      const existing = findPaymentByKey(tx, input.requirementId, idempotencyKey);
      if (existing) {
        const decision = decideIdempotency(existing.requestHash, hash);
        if (decision === "replay") return { created: false, payment: paymentJson(existing) };
        throw conflict("idempotency_conflict", "Idempotency key was already used with a different amount");
      }
    }
    if (snap.requirement.status === "closed") {
      throw conflict("requirement_closed", "Closed requirements do not accept new payments");
    }
    const now = new Date().toISOString();
    const row: PaymentRow = {
      id: newId("pay"),
      requirementId: input.requirementId,
      amountMinor,
      currency: snap.requirement.currency,
      status: "created",
      idempotencyKey: idempotencyKey ?? null,
      requestHash: idempotencyKey ? hash : null,
      createdAt: now,
      updatedAt: now,
    };
    const saved = finishIdempotent(
      insertUnique(
        () => insertPayment(tx, row),
        () => (idempotencyKey ? findPaymentByKey(tx, input.requirementId, idempotencyKey) : undefined),
        (found) => found.requestHash === hash,
      ),
      row,
    );
    if (!saved.created) return { created: false, payment: paymentJson(saved.row) };
    record(tx, "payment", row.id, "payment.created", { requirementId: row.requirementId, amountMinor }, now);
    return { created: true, payment: paymentJson(saved.row) };
  });
}

export function getPaymentView(db: DatabaseSync, id: string): PaymentJson {
  return withReadTransaction(db, (tx) => {
    const row = getPayment(tx, id);
    if (!row) throw notFound("Payment not found");
    return paymentJson(row);
  });
}

export function listPaymentViews(
  db: DatabaseSync,
  query: { status: PaymentStatus | null; requirementId: string | null; cursor: Cursor; limit: number },
): { items: PaymentJson[]; nextCursor: Cursor } {
  return withReadTransaction(db, (tx) => {
    const page = pageResult(
      listPayments(tx, {
        status: query.status,
        requirementId: query.requirementId,
        customerReference: null,
        cursor: query.cursor,
        limit: query.limit + 1,
      }),
      query.limit,
    );
    return { items: page.items.map(paymentJson), nextCursor: page.nextCursor };
  });
}

export function transitionPayment(db: DatabaseSync, id: string, to: PaymentStatus): PaymentJson {
  return withImmediateTransaction(db, (tx) => {
    const payment = getPayment(tx, id);
    if (!payment) throw notFound("Payment not found");
    const snap = loadSnapshot(tx, payment.requirementId);
    const move = paymentMove(payment.status, to);
    if (move === "reject") {
      throw conflict("invalid_transition", `Cannot move a payment from ${payment.status} to ${to}`);
    }
    if (move === "replay") return paymentJson(payment);
    // Capture checks closed itself. Close already refuses in-flight payments;
    // this still rejects a later path that closes without that scan.
    if (snap.requirement.status === "closed") {
      throw conflict("requirement_closed", "Cannot change a payment on a closed requirement");
    }
    const now = new Date().toISOString();
    updatePaymentStatus(tx, id, to, now);
    record(tx, "payment", id, `payment.${to}`, { from: payment.status }, now);
    return paymentJson({ ...payment, status: to, updatedAt: now });
  });
}
