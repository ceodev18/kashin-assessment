# MiniPay — Modelling Decisions

## 1. Refundable balance: derive it from movements

I considered a stored counter, a derived value, and transferable credit. I chose a derived value because the requirement’s refundable amount is not an independent asset: it is the part of successful payments that exceeds the current debt, less refunds already completed or reserved.

`refundable = max(0, captured − requirement amount) − completed refunds − pending refunds`

Only `succeeded` payments count as captured. A `pending` refund reserves the balance immediately; moving it to `completed` does not consume it again, while `cancelled` releases the reservation.

The trade-off is recalculation from the requirement’s payments and refunds. I prefer that to maintaining a second balance that can drift. A transferable credit would also change the business rule: the brief defines refundable balance per requirement, not as customer-wide credit.

**Surprising case:** a requirement of 100 has one successful payment of 100, so refundable is 0. If the requirement is edited down to 70, refundable becomes 30 without another payment. The reverse edit is rejected if it would leave completed plus pending refunds above the new overpayment. This is why the amount edit and refund invariant are checked together.

## 2. Requirement status: store operational state, derive financial state

A single “status” would mix two different questions: *may this requirement accept another payment?* and *how much is still owed or refundable?* I store only the operational answer (`open` / `closed`) and derive the financial figures from payments and refunds.

This means a fully paid requirement can remain open, and a closed requirement can still have outstanding debt or refundable excess. Completing a refund, failing a payment, or editing the amount does not implicitly reopen or close it. Those events change the financial position, not the operator’s decision.

Closing is rejected while a payment is `created` or `processing`; otherwise an in-flight payment could finish after the operator believes the requirement is closed. New payments and payment transitions are blocked once closed. Payment transitions are explicit: `created → processing → succeeded | failed`, with terminal success and failure.

The amount remains editable, but only while the existing completed and pending refunds still fit within the overpayment after the edit. This makes the surprising amount-edit case in decision 1 well-defined instead of silently invalidating past refunds.

## 3. Refund allocation: preserve issuance history, do not pretend to refund a card

The requirement-level refund API does not identify a payment instrument, processor, or settlement reference. Therefore this model cannot determine which card should receive money or whether a processor has actually returned it.

I use FIFO allocation as an accounting explanation: successful payments are ordered by creation time; earlier payments satisfy the debt first; a refund is attributed to the remaining excess. The allocation rows created with the refund preserve what the system attributed at issuance. The ledger separately recalculates the current allocation using the current requirement amount.

That distinction matters after an amount edit. For example, with debt 100 and successful payments of 100, 30, and 30, a refund of 20 is allocated to the second payment. If the debt later rises to 120, the original allocation remains as history, while the current allocation reflects that the second payment now has only 10 of excess. This model supports audit and reconciliation of the requirement-level balance; it does not claim to support instrument-level refunds.

## 4. Specification gaps and assumptions

The brief defines refunds as `pending → completed` but does not say what happens when an operator cancels a pending refund. If pending refunds do not reserve balance, concurrent requests can over-refund; if they do reserve it, the reservation can remain stuck. I added `cancelled`: pending reserves immediately, completion finalizes the movement, and cancellation releases the reservation.

The brief requires payment idempotency but leaves refund retries unspecified. I apply the same rule to both: an identical key and amount replays the original operation; the same key with a different amount returns a conflict. Keys are scoped to a requirement, so identical keys on different requirements do not collide. Without a key, a repeated POST is a new movement.

I also treat `customerReference` as an opaque identifier, require payment/refund currency to follow the requirement, and represent amounts as positive integer minor units. These assumptions keep the model explicit without inventing customer-credit or processor behavior that the brief does not define.

## Scale boundary

The important guarantee is transactional: checking refundable balance and creating the pending refund happen in the same write transaction, so two requests cannot reserve the same excess. SQLite is sufficient for this exercise and keeps the implementation focused. At 100k payments/day, its single-writer model would limit throughput across otherwise unrelated requirements; the same invariant would need to be preserved with a storage strategy that supports more concurrent writes. That is a scaling boundary, not a reason to add production infrastructure to this take-home.
