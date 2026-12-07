import { formatMinor, limitMajorInput, parseMajor } from "@money";
import { useState, type FormEvent } from "react";
import type { Ledger } from "../types";

export function PaymentPanel({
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
  onTransition: (id: string, action: "processing" | "succeed" | "fail") => Promise<void>;
}) {
  const currency = ledger.requirement.currency;
  const [amount, setAmount] = useState("");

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

  async function move(id: string, action: "processing" | "succeed" | "fail") {
    onBegin();
    try {
      await onTransition(id, action);
    } catch (err) {
      onFail(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div>
      <h2>Payments</h2>
      {ledger.requirement.status === "open" ? (
        <form onSubmit={submit} className="row">
          <label>
            Payment amount
            <span className="amount">
              <input inputMode="decimal" value={amount} onChange={(event) => setAmount(limitMajorInput(event.target.value, currency))} required />
              <span aria-hidden="true">{currency}</span>
            </span>
          </label>
          <button type="submit">Create payment</button>
        </form>
      ) : (
        <p className="muted">This requirement is closed to new payments.</p>
      )}
      {error ? <p className="error">{error}</p> : null}
      <table>
        <colgroup>
          <col style={{ width: "14%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "16%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "28%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>Payment</th>
            <th className="num">Amount</th>
            <th>Status</th>
            <th className="num">Applied to debt</th>
            <th className="num">Excess</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {ledger.payments.length === 0 ? (
            <tr>
              <td colSpan={6} className="muted">No payments yet.</td>
            </tr>
          ) : (
            ledger.payments.map((payment, index) => (
              <tr key={payment.id} data-testid="payment-row" data-status={payment.status}>
                <td>Payment {index + 1}</td>
                <td className="num">{formatMinor(payment.amountMinor, payment.currency)}</td>
                <td>{payment.status}</td>
                <td className="num">{formatMinor(payment.appliedToDebtMinor, payment.currency)}</td>
                <td className="num">{formatMinor(payment.excessMinor, payment.currency)}</td>
                <td>
                  <div className="actions">
                    {payment.status === "created" ? (
                      <button type="button" onClick={() => void move(payment.id, "processing")}>
                        Mark processing
                      </button>
                    ) : null}
                    {payment.status === "processing" ? (
                      <>
                        <button type="button" onClick={() => void move(payment.id, "succeed")}>
                          Mark succeeded
                        </button>
                        <button type="button" className="secondary" onClick={() => void move(payment.id, "fail")}>
                          Mark failed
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
