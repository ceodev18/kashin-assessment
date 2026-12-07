import { formatMajor, formatMinor, limitMajorInput, parseMajor } from "@money";
import { useEffect, useState, type FormEvent } from "react";
import type { Ledger as LedgerView } from "../types";
import { Ledger } from "./Ledger";
import { PaymentPanel } from "./PaymentPanel";
import { RefundPanel } from "./RefundPanel";

export function RequirementDetail({
  ledger,
  closeError,
  onPatch,
  onClose,
  onReopen,
  onCreatePayment,
  onPayment,
  onCreateRefund,
  onRefund,
}: {
  ledger: LedgerView;
  closeError: string | null;
  onPatch: (amountMinor: number) => Promise<void>;
  onClose: () => Promise<void>;
  onReopen: () => Promise<void>;
  onCreatePayment: (amountMinor: number) => Promise<void>;
  onPayment: (id: string, action: "processing" | "succeed" | "fail") => Promise<void>;
  onCreateRefund: (amountMinor: number) => Promise<void>;
  onRefund: (id: string, action: "complete" | "cancel") => Promise<void>;
}) {
  const { requirement } = ledger;
  const [amount, setAmount] = useState(formatMajor(requirement.amountMinor, requirement.currency));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [refundError, setRefundError] = useState<string | null>(null);

  useEffect(() => {
    setAmount(formatMajor(requirement.amountMinor, requirement.currency));
  }, [requirement.amountMinor, requirement.currency, requirement.id]);

  useEffect(() => {
    setAmountError(null);
    setPaymentError(null);
    setRefundError(null);
  }, [requirement.id]);

  function begin() {
    setAmountError(null);
    setPaymentError(null);
    setRefundError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    begin();
    try {
      await onPatch(parseMajor(amount, requirement.currency));
    } catch (err) {
      setAmountError(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <section className="ledger">
      <h1>{requirement.customerReference}</h1>
      <p className="lede">
        {requirement.status} · {formatMinor(requirement.amountMinor, requirement.currency)} · refunded{" "}
        {formatMinor(requirement.refundedMinor, requirement.currency)} · pending{" "}
        {formatMinor(requirement.refundPendingMinor, requirement.currency)}
      </p>
      <Ledger ledger={ledger} />
      <form onSubmit={submit} className="row">
        <label>
          New amount
          <span className="amount">
            <input inputMode="decimal" value={amount} onChange={(event) => setAmount(limitMajorInput(event.target.value, requirement.currency))} required />
            <span aria-hidden="true">{requirement.currency}</span>
          </span>
        </label>
        <button type="submit">Update amount</button>
      </form>
      {amountError ? <p className="error" data-testid="amount-error">{amountError}</p> : null}
      <div className="row">
        <button type="button" onClick={() => { begin(); void onClose().catch(() => undefined); }}>
          Close requirement
        </button>
        <button type="button" className="secondary" onClick={() => { begin(); void onReopen().catch(() => undefined); }}>
          Reopen requirement
        </button>
      </div>
      {closeError ? <p className="error" data-testid="close-error">{closeError}</p> : null}
      <PaymentPanel
        ledger={ledger}
        error={paymentError}
        onBegin={begin}
        onFail={setPaymentError}
        onCreate={onCreatePayment}
        onTransition={onPayment}
      />
      <RefundPanel
        ledger={ledger}
        error={refundError}
        onBegin={begin}
        onFail={setRefundError}
        onCreate={onCreateRefund}
        onTransition={onRefund}
      />
    </section>
  );
}
