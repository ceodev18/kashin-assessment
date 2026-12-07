import type { DatabaseSync } from "node:sqlite";
import { withReadTransaction } from "../db/client.js";
import { currentAllocations, paymentExcesses, succeededPayments, liveRefunds } from "../domain/balances.js";
import { byCreated } from "../domain/order.js";
import { loadSnapshot } from "./snapshot.js";
import { paymentJson, refundJson, requirementView, type PaymentJson, type RefundJson } from "./views.js";
import type { RequirementView } from "../domain/types.js";

export type Ledger = {
  requirement: RequirementView;
  payments: Array<PaymentJson & { appliedToDebtMinor: number; excessMinor: number }>;
  refunds: Array<RefundJson & { currentAllocations: { paymentId: string; amountMinor: number }[] }>;
};

export function getLedger(db: DatabaseSync, requirementId: string): Ledger {
  return withReadTransaction(db, (tx) => {
    const snap = loadSnapshot(tx, requirementId);
    const succeeded = succeededPayments(snap.payments).slice().sort(byCreated);
    const excesses = paymentExcesses(snap.requirement.amountMinor, succeeded);
    const excessByPayment = new Map(excesses.map((excess) => [excess.paymentId, excess.excessMinor]));
    const current = currentAllocations(
      snap.requirement.amountMinor,
      succeeded,
      liveRefunds(snap.refunds).slice().sort(byCreated),
    );
    return {
      requirement: requirementView(snap.requirement, snap.payments, snap.refunds),
      payments: snap.payments.map((payment) => {
        const excessMinor = excessByPayment.get(payment.id) ?? 0;
        const appliedToDebtMinor = payment.status === "succeeded" ? payment.amountMinor - excessMinor : 0;
        return { ...paymentJson(payment), appliedToDebtMinor, excessMinor };
      }),
      refunds: snap.refunds.map((refund) => ({
        ...refundJson(refund, snap.allocations),
        currentAllocations: current.get(refund.id) ?? [],
      })),
    };
  });
}
