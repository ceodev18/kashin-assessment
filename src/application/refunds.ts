import type { DatabaseSync } from "node:sqlite";
import { withImmediateTransaction, withReadTransaction } from "../db/client.js";
import { allocateFifo, assignedByPayment, figures, paymentExcesses, succeededPayments } from "../domain/balances.js";
import { conflict, notFound } from "../domain/errors.js";
import { decideIdempotency } from "../domain/idempotency.js";
import { newId } from "../domain/ids.js";
import { assertAmountMinor, assertIdempotencyKey, requestHash } from "../domain/money.js";
import { byCreated } from "../domain/order.js";
import { refundMove } from "../domain/transitions.js";
import type { RefundRow, RefundStatus } from "../domain/types.js";
import { insertAllocation, listAllocationsForRefund } from "../repositories/allocations.js";
import { finishIdempotent } from "./idempotentSave.js";
import { insertUnique } from "../repositories/idempotent.js";
import { findRefundByKey, getRefund, insertRefund, listRefunds, updateRefundStatus } from "../repositories/refunds.js";
import { record } from "./events.js";
import { pageResult } from "./page.js";
import type { Cursor } from "./requirements.js";
import { loadSnapshot } from "./snapshot.js";
import { refundJson, type RefundJson } from "./views.js";

export function createRefund(
  db: DatabaseSync,
  input: { requirementId: string; amountMinor: number; idempotencyKey?: string },
): { created: boolean; refund: RefundJson } {
  const amountMinor = assertAmountMinor(input.amountMinor);
  const idempotencyKey = input.idempotencyKey === undefined ? undefined : assertIdempotencyKey(input.idempotencyKey);
  const hash = requestHash(amountMinor);
  return withImmediateTransaction(db, (tx) => {
    const snap = loadSnapshot(tx, input.requirementId);
    if (idempotencyKey) {
      const existing = findRefundByKey(tx, input.requirementId, idempotencyKey);
      if (existing) {
        const decision = decideIdempotency(existing.requestHash, hash);
        if (decision === "replay") return { created: false, refund: refundJson(existing, snap.allocations) };
        throw conflict("idempotency_conflict", "Idempotency key was already used with a different amount");
      }
    }
    const current = figures(snap.requirement.amountMinor, snap.payments, snap.refunds);
    if (amountMinor > current.refundableMinor) {
      throw conflict("insufficient_refundable", "Refund exceeds the refundable balance");
    }
    const now = new Date().toISOString();
    const row: RefundRow = {
      id: newId("rfd"),
      requirementId: input.requirementId,
      amountMinor,
      currency: snap.requirement.currency,
      status: "pending",
      idempotencyKey: idempotencyKey ?? null,
      requestHash: idempotencyKey ? hash : null,
      createdAt: now,
      updatedAt: now,
    };
    const saved = finishIdempotent(
      insertUnique(
        () => insertRefund(tx, row),
        () => (idempotencyKey ? findRefundByKey(tx, input.requirementId, idempotencyKey) : undefined),
        (found) => found.requestHash === hash,
      ),
      row,
    );
    if (!saved.created) return { created: false, refund: refundJson(saved.row, snap.allocations) };
    const succeeded = succeededPayments(snap.payments).slice().sort(byCreated);
    const slices = allocateFifo(
      amountMinor,
      paymentExcesses(snap.requirement.amountMinor, succeeded),
      assignedByPayment(snap.refunds, snap.allocations),
    );
    const stored = slices.map((slice) => ({
      id: newId("alc"),
      refundId: row.id,
      paymentId: slice.paymentId,
      amountMinor: slice.amountMinor,
    }));
    for (const allocation of stored) insertAllocation(tx, allocation);
    record(tx, "refund", saved.row.id, "refund.created", { requirementId: saved.row.requirementId, amountMinor }, now);
    return { created: true, refund: refundJson(saved.row, stored) };
  });
}

export function getRefundView(db: DatabaseSync, id: string): RefundJson {
  return withReadTransaction(db, (tx) => {
    const row = getRefund(tx, id);
    if (!row) throw notFound("Refund not found");
    return refundJson(row, listAllocationsForRefund(tx, id));
  });
}

export function listRefundViews(
  db: DatabaseSync,
  query: { status: RefundStatus | null; requirementId: string | null; cursor: Cursor; limit: number },
): { items: RefundJson[]; nextCursor: Cursor } {
  return withReadTransaction(db, (tx) => {
    const page = pageResult(
      listRefunds(tx, {
        status: query.status,
        requirementId: query.requirementId,
        customerReference: null,
        cursor: query.cursor,
        limit: query.limit + 1,
      }),
      query.limit,
    );
    return {
      items: page.items.map((row) => refundJson(row, listAllocationsForRefund(tx, row.id))),
      nextCursor: page.nextCursor,
    };
  });
}

export function transitionRefund(db: DatabaseSync, id: string, to: RefundStatus): RefundJson {
  return withImmediateTransaction(db, (tx) => {
    const refund = getRefund(tx, id);
    if (!refund) throw notFound("Refund not found");
    const move = refundMove(refund.status, to);
    if (move === "reject") throw conflict("invalid_transition", `Cannot move a refund from ${refund.status} to ${to}`);
    const allocations = listAllocationsForRefund(tx, id);
    if (move === "replay") return refundJson(refund, allocations);
    const now = new Date().toISOString();
    updateRefundStatus(tx, id, to, now);
    record(tx, "refund", id, `refund.${to}`, { from: refund.status }, now);
    return refundJson({ ...refund, status: to, updatedAt: now }, allocations);
  });
}
