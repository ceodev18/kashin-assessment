import type { AllocationRow, DomainEventRow, PaymentRow, RefundRow, RequirementRow } from "../domain/types.js";

type Raw = Record<string, unknown>;

export function requirementFrom(row: Raw): RequirementRow {
  return {
    id: String(row.id),
    customerReference: String(row.customer_reference),
    currency: String(row.currency),
    amountMinor: Number(row.amount_minor),
    status: row.status as RequirementRow["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function paymentFrom(row: Raw): PaymentRow {
  return {
    id: String(row.id),
    requirementId: String(row.requirement_id),
    amountMinor: Number(row.amount_minor),
    currency: String(row.currency),
    status: row.status as PaymentRow["status"],
    idempotencyKey: row.idempotency_key === null ? null : String(row.idempotency_key),
    requestHash: row.request_hash === null ? null : String(row.request_hash),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function refundFrom(row: Raw): RefundRow {
  return {
    id: String(row.id),
    requirementId: String(row.requirement_id),
    amountMinor: Number(row.amount_minor),
    currency: String(row.currency),
    status: row.status as RefundRow["status"],
    idempotencyKey: row.idempotency_key === null ? null : String(row.idempotency_key),
    requestHash: row.request_hash === null ? null : String(row.request_hash),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function allocationFrom(row: Raw): AllocationRow {
  return {
    id: String(row.id),
    refundId: String(row.refund_id),
    paymentId: String(row.payment_id),
    amountMinor: Number(row.amount_minor),
  };
}

export function eventFrom(row: Raw): DomainEventRow {
  return {
    id: String(row.id),
    aggregateType: String(row.aggregate_type),
    aggregateId: String(row.aggregate_id),
    type: String(row.type),
    payloadJson: String(row.payload_json),
    createdAt: String(row.created_at),
  };
}
