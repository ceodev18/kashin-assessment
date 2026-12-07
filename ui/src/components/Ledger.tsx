import { formatMinor } from "@money";
import type { Ledger as LedgerView } from "../types";

export function Ledger({ ledger }: { ledger: LedgerView }) {
  const { requirement } = ledger;
  return (
    <div className="figures">
      <div>
        Captured
        <strong data-testid="ledger-captured">{formatMinor(requirement.capturedMinor, requirement.currency)}</strong>
      </div>
      <div>
        Outstanding
        <strong data-testid="ledger-outstanding">{formatMinor(requirement.outstandingMinor, requirement.currency)}</strong>
      </div>
      <div>
        Refundable
        <strong data-testid="ledger-refundable">{formatMinor(requirement.refundableMinor, requirement.currency)}</strong>
      </div>
    </div>
  );
}
