import { limitMajorInput, parseMajor } from "@money";
import { useState, type FormEvent } from "react";

export function RequirementForm({
  onCreate,
  onError,
}: {
  onCreate: (input: { customerReference: string; currency: string; amountMinor: number }) => Promise<void>;
  onError: (err: unknown) => void;
}) {
  const [customerReference, setCustomerReference] = useState("");
  const [currency, setCurrency] = useState("PEN");
  const [amount, setAmount] = useState("100.00");

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await onCreate({ customerReference, currency, amountMinor: parseMajor(amount, currency) });
      setCustomerReference("");
    } catch (err) {
      onError(err);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        Customer reference
        <input value={customerReference} onChange={(event) => setCustomerReference(event.target.value)} required />
      </label>
      <label>
        Currency
        <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
          <option value="PEN">Sol (PEN)</option>
        </select>
      </label>
      <label>
        Amount
        <span className="amount">
          <input inputMode="decimal" value={amount} onChange={(event) => setAmount(limitMajorInput(event.target.value, currency))} required />
          <span aria-hidden="true">{currency}</span>
        </span>
      </label>
      <button type="submit">Create requirement</button>
    </form>
  );
}
