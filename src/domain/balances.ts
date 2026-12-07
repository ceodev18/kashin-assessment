import { validation } from "./errors.js";
import type { AllocationRow, Figures, PaymentRow, PaymentStatus, RefundRow, RefundStatus } from "./types.js";

const MAX_MINOR = BigInt(Number.MAX_SAFE_INTEGER);

function addMinor(left: number, right: number): number {
  const sum = BigInt(left) + BigInt(right);
  if (sum > MAX_MINOR) throw validation("Accumulated amount exceeds the safe integer limit");
  return Number(sum);
}

type AmountStatus<S extends string> = { status: S; amountMinor: number };

export type Excess = { paymentId: string; excessMinor: number };
export type Slice = { paymentId: string; amountMinor: number };

export class AllocationError extends Error {
  constructor() {
    super("Allocation exceeded available excess");
    this.name = "AllocationError";
  }
}

export function figures(
  amountMinor: number,
  payments: AmountStatus<PaymentStatus>[],
  refunds: AmountStatus<RefundStatus>[],
): Figures {
  let capturedMinor = 0;
  for (const payment of payments) {
    if (payment.status === "succeeded") capturedMinor = addMinor(capturedMinor, payment.amountMinor);
  }
  let refundedMinor = 0;
  let refundPendingMinor = 0;
  for (const refund of refunds) {
    if (refund.status === "completed") refundedMinor = addMinor(refundedMinor, refund.amountMinor);
    else if (refund.status === "pending") refundPendingMinor = addMinor(refundPendingMinor, refund.amountMinor);
  }
  const live = addMinor(refundedMinor, refundPendingMinor);
  const excess = Math.max(0, capturedMinor - amountMinor);
  return {
    capturedMinor,
    refundedMinor,
    refundPendingMinor,
    outstandingMinor: Math.max(0, amountMinor - capturedMinor),
    refundableMinor: excess - live,
  };
}

export function amountChangeAllowed(capturedMinor: number, liveRefundMinor: number, nextAmountMinor: number): boolean {
  return liveRefundMinor <= Math.max(0, capturedMinor - nextAmountMinor);
}

export function paymentExcesses(amountMinor: number, succeeded: { id: string; amountMinor: number }[]): Excess[] {
  let debt = amountMinor;
  const excesses: Excess[] = [];
  for (const payment of succeeded) {
    const applied = Math.min(payment.amountMinor, debt);
    debt -= applied;
    excesses.push({ paymentId: payment.id, excessMinor: payment.amountMinor - applied });
  }
  return excesses;
}

export function assignedByPayment(
  refunds: Pick<RefundRow, "id" | "status">[],
  allocations: Pick<AllocationRow, "refundId" | "paymentId" | "amountMinor">[],
): Map<string, number> {
  const live = new Set(
    refunds.filter((refund) => refund.status === "pending" || refund.status === "completed").map((refund) => refund.id),
  );
  const assigned = new Map<string, number>();
  for (const allocation of allocations) {
    if (!live.has(allocation.refundId)) continue;
    assigned.set(allocation.paymentId, addMinor(assigned.get(allocation.paymentId) ?? 0, allocation.amountMinor));
  }
  return assigned;
}

export function allocateFifo(amountMinor: number, excesses: Excess[], already: Map<string, number>): Slice[] {
  let left = amountMinor;
  const slices: Slice[] = [];
  for (const excess of excesses) {
    const free = Math.max(0, excess.excessMinor - (already.get(excess.paymentId) ?? 0));
    const take = Math.min(left, free);
    if (take > 0) {
      slices.push({ paymentId: excess.paymentId, amountMinor: take });
      left -= take;
    }
  }
  if (left !== 0) throw new AllocationError();
  return slices;
}

export function currentAllocations(
  amountMinor: number,
  succeeded: { id: string; amountMinor: number }[],
  liveRefunds: { id: string; amountMinor: number }[],
): Map<string, Slice[]> {
  const excesses = paymentExcesses(amountMinor, succeeded);
  const used = new Map<string, number>();
  const byRefund = new Map<string, Slice[]>();
  for (const refund of liveRefunds) {
    const slices = allocateFifo(refund.amountMinor, excesses, used);
    byRefund.set(refund.id, slices);
    for (const slice of slices) {
      used.set(slice.paymentId, addMinor(used.get(slice.paymentId) ?? 0, slice.amountMinor));
    }
  }
  return byRefund;
}

export function succeededPayments(payments: PaymentRow[]): PaymentRow[] {
  return payments.filter((payment) => payment.status === "succeeded");
}

export function liveRefunds(refunds: RefundRow[]): RefundRow[] {
  return refunds.filter((refund) => refund.status === "pending" || refund.status === "completed");
}
