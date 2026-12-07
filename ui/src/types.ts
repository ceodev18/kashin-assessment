export type Requirement = {
  id: string;
  customerReference: string;
  currency: string;
  amountMinor: number;
  status: "open" | "closed";
  capturedMinor: number;
  refundedMinor: number;
  refundPendingMinor: number;
  outstandingMinor: number;
  refundableMinor: number;
};

export type Slice = { paymentId: string; amountMinor: number };

export type Ledger = {
  requirement: Requirement;
  payments: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    status: "created" | "processing" | "succeeded" | "failed";
    appliedToDebtMinor: number;
    excessMinor: number;
  }>;
  refunds: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    status: "pending" | "completed" | "cancelled";
    issuanceAllocations: Slice[];
    currentAllocations: Slice[];
  }>;
};
