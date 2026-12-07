import type { DatabaseSync } from "node:sqlite";
import { withImmediateTransaction, withReadTransaction } from "../db/client.js";
import { amountChangeAllowed, figures } from "../domain/balances.js";
import { conflict, notFound } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { assertAmountMinor, assertCurrency, assertCustomerReference } from "../domain/money.js";
import { requirementMove } from "../domain/transitions.js";
import type { RequirementStatus, RequirementView } from "../domain/types.js";
import { countInFlightPayments } from "../repositories/payments.js";
import { listPaymentsForRequirement } from "../repositories/payments.js";
import { listRefundsForRequirement } from "../repositories/refunds.js";
import {
  getRequirement,
  insertRequirement,
  listRequirements,
  updateRequirementAmount,
  updateRequirementStatus,
} from "../repositories/requirements.js";
import { record } from "./events.js";
import { pageResult } from "./page.js";
import { loadSnapshot } from "./snapshot.js";
import { requirementView } from "./views.js";

export type Cursor = { createdAt: string; id: string } | null;

export function createRequirement(
  db: DatabaseSync,
  input: { customerReference: string; currency: string; amountMinor: number },
): RequirementView {
  const customerReference = assertCustomerReference(input.customerReference);
  const currency = assertCurrency(input.currency);
  const amountMinor = assertAmountMinor(input.amountMinor);
  const now = new Date().toISOString();
  const row = {
    id: newId("req"),
    customerReference,
    currency,
    amountMinor,
    status: "open" as const,
    createdAt: now,
    updatedAt: now,
  };
  return withImmediateTransaction(db, (tx) => {
    insertRequirement(tx, row);
    record(tx, "requirement", row.id, "requirement.created", { amountMinor, currency }, now);
    return requirementView(row, [], []);
  });
}

export function getRequirementView(db: DatabaseSync, id: string): RequirementView {
  return withReadTransaction(db, (tx) => requirementViewOf(tx, id));
}

export function listRequirementViews(
  db: DatabaseSync,
  query: { status: RequirementStatus | null; customerReference: string | null; cursor: Cursor; limit: number },
): { items: RequirementView[]; nextCursor: Cursor } {
  return withReadTransaction(db, (tx) => {
    const page = pageResult(
      listRequirements(tx, {
        status: query.status,
        customerReference: query.customerReference,
        requirementId: null,
        cursor: query.cursor,
        limit: query.limit + 1,
      }),
      query.limit,
    );
    return {
      items: page.items.map((row) =>
        requirementView(row, listPaymentsForRequirement(tx, row.id), listRefundsForRequirement(tx, row.id)),
      ),
      nextCursor: page.nextCursor,
    };
  });
}

export function patchRequirementAmount(db: DatabaseSync, id: string, amountMinor: number): RequirementView {
  const nextAmount = assertAmountMinor(amountMinor);
  return withImmediateTransaction(db, (tx) => {
    const snap = loadSnapshot(tx, id);
    const current = figures(snap.requirement.amountMinor, snap.payments, snap.refunds);
    const live = current.refundedMinor + current.refundPendingMinor;
    if (!amountChangeAllowed(current.capturedMinor, live, nextAmount)) {
      throw conflict("invariant_violation", "Amount change would leave refunds above the overpayment");
    }
    const now = new Date().toISOString();
    updateRequirementAmount(tx, id, nextAmount, now);
    record(tx, "requirement", id, "requirement.amount_changed", { amountMinor: nextAmount }, now);
    return requirementView({ ...snap.requirement, amountMinor: nextAmount, updatedAt: now }, snap.payments, snap.refunds);
  });
}

export function setRequirementStatus(db: DatabaseSync, id: string, status: RequirementStatus): RequirementView {
  return withImmediateTransaction(db, (tx) => {
    const snap = loadSnapshot(tx, id);
    const move = requirementMove(snap.requirement.status, status);
    if (move === "replay") return requirementView(snap.requirement, snap.payments, snap.refunds);
    if (status === "closed" && countInFlightPayments(tx, id) > 0) {
      throw conflict("payments_in_flight", "Close is refused while a payment is created or processing");
    }
    const now = new Date().toISOString();
    updateRequirementStatus(tx, id, status, now);
    record(tx, "requirement", id, status === "closed" ? "requirement.closed" : "requirement.reopened", {}, now);
    return requirementView({ ...snap.requirement, status, updatedAt: now }, snap.payments, snap.refunds);
  });
}

function requirementViewOf(tx: Parameters<typeof getRequirement>[0], id: string): RequirementView {
  const row = getRequirement(tx, id);
  if (!row) throw notFound("Requirement not found");
  return requirementView(row, listPaymentsForRequirement(tx, id), listRefundsForRequirement(tx, id));
}
