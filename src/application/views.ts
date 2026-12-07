import { figures } from "../domain/balances.js";
import type { AllocationRow, PaymentRow, RefundRow, RequirementRow, RequirementView } from "../domain/types.js";

export type AllocationJson = { paymentId: string; amountMinor: number };

export type PaymentJson = {
  id: string;
  requirementId: string;
  amountMinor: number;
  currency: string;
  status: PaymentRow["status"];
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RefundJson = {
  id: string;
  requirementId: string;
  amountMinor: number;
  currency: string;
  status: RefundRow["status"];
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  issuanceAllocations: AllocationJson[];
};

export function requirementView(row: RequirementRow, payments: PaymentRow[], refunds: RefundRow[]): RequirementView {
  return { ...row, ...figures(row.amountMinor, payments, refunds) };
}

export function paymentJson(row: PaymentRow): PaymentJson {
  return {
    id: row.id,
    requirementId: row.requirementId,
    amountMinor: row.amountMinor,
    currency: row.currency,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function refundJson(row: RefundRow, allocations: AllocationRow[]): RefundJson {
  return {
    id: row.id,
    requirementId: row.requirementId,
    amountMinor: row.amountMinor,
    currency: row.currency,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    issuanceAllocations: allocations
      .filter((allocation) => allocation.refundId === row.id)
      .map((allocation) => ({ paymentId: allocation.paymentId, amountMinor: allocation.amountMinor })),
  };
}
