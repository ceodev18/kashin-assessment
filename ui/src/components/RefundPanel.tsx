import { formatMinor, limitMajorInput, parseMajor } from "@money";
import { useState, type FormEvent } from "react";
import type { Ledger, Slice } from "../types";

function describe(rows: Slice[], payments: Ledger["payments"], currency: string): string {
  if (rows.length === 0) return "—";
  return rows
    .map((row) => {
      const index = payments.findIndex((payment) => payment.id === row.paymentId);
      const name = index >= 0 ? `Payment ${index + 1}` : row.paymentId;
      return `${name} ${formatMinor(row.amountMinor, currency)}`;
    })
    .join(", ");
}

export function RefundPanel({
  ledger,
  error,
  onBegin,
  onFail,
  onCreate,
  onTransition,
}: {
  ledger: Ledger;
  error: string | null;
  onBegin: () => void;
  onFail: (message: string) => void;
  onCreate: (amountMinor: number) => Promise<void>;
  onTransition: (id: string, action: "complete" | "cancel") => Promise<void>;
}) {
  const currency = ledger.requirement.currency;
  const [amount, setAmount] = useState("");

  async function move(id: string, action: "complete" | "cancel") {
    onBegin();
    try {
      await onTransition(id, action);
    } catch (err) {
      onFail(err instanceof Error ? err.message : "Request failed");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    onBegin();
    try {
      await onCreate(parseMajor(amount, currency));
      setAmount("");
    } catch (err) {
      onFail(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div>
      <h2>Refunds</h2>
      <form onSubmit={submit} className="row">
        <label>
          Refund amount
          <span className="amount">
            <input inputMode="decimal" value={amount} onChange={(event) => setAmount(limitMajorInput(event.target.value, currency))} required />
            <span aria-hidden="true">{currency}</span>
          </span>
        </label>
        <button type="submit">Create refund</button>
      </form>
      <p className="muted">Up to {formatMinor(ledger.requirement.refundableMinor, currency)} can go back.</p>
      {error ? <p className="error" data-testid="form-error">{error}</p> : null}
      <table>
        <colgroup>
          <col style={{ width: "12%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "22%" }} />
          <col style={{ width: "22%" }} />
          <col style={{ width: "18%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>Refund</th>
            <th className="num">Amount</th>
            <th>Status</th>
            <th>Issued against</th>
            <th>Current split</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {ledger.refunds.length === 0 ? (
            <tr>
              <td colSpan={6} className="muted">No refunds yet.</td>
            </tr>
          ) : (
            ledger.refunds.map((refund, index) => (
              <tr key={refund.id} data-testid="refund-row" data-status={refund.status}>
                <td>Refund {index + 1}</td>
                <td className="num">{formatMinor(refund.amountMinor, refund.currency)}</td>
                <td>{refund.status}</td>
                <td data-testid="ledger-issuance">{describe(refund.issuanceAllocations, ledger.payments, currency)}</td>
                <td data-testid="ledger-current">{describe(refund.currentAllocations, ledger.payments, currency)}</td>
                <td>
                  <div className="actions">
                    {refund.status === "pending" ? (
                      <>
                        <button type="button" onClick={() => void move(refund.id, "complete")}>
                          Complete refund
                        </button>
                        <button type="button" className="secondary" onClick={() => void move(refund.id, "cancel")}>
                          Cancel refund
                        </button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
