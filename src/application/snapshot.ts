import type { Tx } from "../db/client.js";
import { notFound } from "../domain/errors.js";
import type { AllocationRow, PaymentRow, RefundRow, RequirementRow } from "../domain/types.js";
import { listAllocationsForRequirement } from "../repositories/allocations.js";
import { listPaymentsForRequirement } from "../repositories/payments.js";
import { listRefundsForRequirement } from "../repositories/refunds.js";
import { getRequirement } from "../repositories/requirements.js";

export type Snapshot = {
  requirement: RequirementRow;
  payments: PaymentRow[];
  refunds: RefundRow[];
  allocations: AllocationRow[];
};

export function loadSnapshot(tx: Tx, requirementId: string): Snapshot {
  const requirement = getRequirement(tx, requirementId);
  if (!requirement) throw notFound("Requirement not found");
  return {
    requirement,
    payments: listPaymentsForRequirement(tx, requirementId),
    refunds: listRefundsForRequirement(tx, requirementId),
    allocations: listAllocationsForRequirement(tx, requirementId),
  };
}
