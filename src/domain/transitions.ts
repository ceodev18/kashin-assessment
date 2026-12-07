import type { PaymentStatus, RefundStatus, RequirementStatus } from "./types.js";

export type Move = "apply" | "replay" | "reject";

const paymentNext: Record<PaymentStatus, readonly PaymentStatus[]> = {
  created: ["processing"],
  processing: ["succeeded", "failed"],
  succeeded: [],
  failed: [],
};

const refundNext: Record<RefundStatus, readonly RefundStatus[]> = {
  pending: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function paymentMove(from: PaymentStatus, to: PaymentStatus): Move {
  if (from === to) return "replay";
  return paymentNext[from].includes(to) ? "apply" : "reject";
}

export function refundMove(from: RefundStatus, to: RefundStatus): Move {
  if (from === to) return "replay";
  return refundNext[from].includes(to) ? "apply" : "reject";
}

export function requirementMove(from: RequirementStatus, to: RequirementStatus): Move {
  return from === to ? "replay" : "apply";
}
