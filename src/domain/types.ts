export type RequirementStatus = "open" | "closed";
export type PaymentStatus = "created" | "processing" | "succeeded" | "failed";
export type RefundStatus = "pending" | "completed" | "cancelled";

export type RequirementRow = {
  id: string;
  customerReference: string;
  currency: string;
  amountMinor: number;
  status: RequirementStatus;
  createdAt: string;
  updatedAt: string;
};

export type PaymentRow = {
  id: string;
  requirementId: string;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  idempotencyKey: string | null;
  requestHash: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RefundRow = {
  id: string;
  requirementId: string;
  amountMinor: number;
  currency: string;
  status: RefundStatus;
  idempotencyKey: string | null;
  requestHash: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AllocationRow = {
  id: string;
  refundId: string;
  paymentId: string;
  amountMinor: number;
};

export type DomainEventRow = {
  id: string;
  aggregateType: string;
  aggregateId: string;
  type: string;
  payloadJson: string;
  createdAt: string;
};

export type Figures = {
  capturedMinor: number;
  refundedMinor: number;
  refundPendingMinor: number;
  outstandingMinor: number;
  refundableMinor: number;
};

export type RequirementView = RequirementRow & Figures;

export type Timed = { createdAt: string; id: string };
