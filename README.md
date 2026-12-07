# MiniPay

REST API and a single-page UI for a payment requirement, the payments posted against it, and refunds of the overpayment only. The model is in [DECISIONS.md](DECISIONS.md).

## Run

Node 26.14.0 and pnpm 9 or newer. That Node release is the current LTS; `node:sqlite` is a release candidate there and loads with a plain `node` process, with no experimental flag. `.nvmrc` pins `26.14.0`, so `nvm use` selects it.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm start
```

`pnpm start` builds the page and then serves the API and that page together on [http://localhost:3000](http://localhost:3000). There is no separate UI process.

| Variable | Default | Role |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DATABASE_PATH` | `data/minipay.sqlite` | SQLite file. Rows stay across restarts. Set `:memory:` for an empty database on every start. |

`pnpm typecheck` checks the API and the UI. `pnpm test` runs Vitest with coverage. Tests use a temporary database, not `DATABASE_PATH`.

## Money on the wire

Amounts are integers in minor units (`amountMinor`) plus an ISO 4217 `currency`. One currency per requirement. The screen lists PEN, the sol, because the operation is in Peru. Floats, zero, and negatives are rejected before any write.

A requirement read always includes the derived figures:

- `capturedMinor` — succeeded payments
- `refundedMinor` — completed refunds
- `refundPendingMinor` — pending refunds; these already reserve the cap
- `outstandingMinor` — still owed by the customer
- `refundableMinor` — excess still available to refund

## API

Errors are `{ "error": { "code", "message", "details" } }`. Validation is 400, a missing row is 404, and a broken transition, a broken invariant, a refused amount edit, or the same key reused on the same requirement with a different body is 409. The first insert returns 201. Replaying that key with the same body returns 200 and the original row, and does not insert another.

`Idempotency-Key` is optional on `POST /requirements/:id/payments` and `POST /requirements/:id/refunds`. Each table has its own `UNIQUE (requirement_id, idempotency_key) WHERE idempotency_key IS NOT NULL`. The same key on a different requirement is a different charge. Payment keys and refund keys do not collide.

- `POST /requirements` `{ customerReference, currency, amountMinor }`
- `GET /requirements?status&customerReference&limit&cursor`
- `GET /requirements/:id`
- `PATCH /requirements/:id` `{ amountMinor }`
- `POST /requirements/:id/close` and `POST /requirements/:id/reopen` — close returns 409 while any payment is `created` or `processing`
- `GET /requirements/:id/ledger` — payments, refunds, issuance allocation, current FIFO walk, figures
- `POST /requirements/:id/payments` `{ amountMinor }`
- `GET /payments?status&requirementId&limit&cursor` and `GET /payments/:id`
- `POST /payments/:id/processing`, `/succeed`, `/fail`
- `POST /requirements/:id/refunds` `{ amountMinor }`
- `GET /refunds?status&requirementId&limit&cursor` and `GET /refunds/:id`
- `POST /refunds/:id/complete` and `POST /refunds/:id/cancel`
- `GET /health`

Cursor pages use `(createdAt, id)`. Default `limit` is 20, maximum 100. Unknown JSON fields are rejected.

Payment transitions are `created → processing → succeeded | failed`. Refunds are `pending → completed | cancelled`. Requirements are `open → closed → open`. Calling the transition a row is already in returns 200 and does not write: `/processing`, `/succeed`, `/fail`, `/complete`, `/cancel`, `/close`, and `/reopen`. Skipping a step or reversing a terminal state returns 409. A payment still in `created` or `processing` must reach a terminal state before close; those moves run only while the requirement is `open`. A call that would change a payment returns 409 when the requirement is closed. Repeating `succeed` on a payment that is already `succeeded` stays 200.

The page at `/` creates a requirement, lists them, posts a payment, drives its transitions, and refunds the excess. The requirement panel is the back office: money in, money out, still owed, still refundable, and both FIFO answers when an amount edit has pulled them apart.

## Guarantees

These are the ones the code is written to, and the ones the tests lock.

- Every write that moves money or edits an amount runs in `BEGIN IMMEDIATE`. The use case loads the rows, checks the invariant, and inserts before commit. Repository methods take that open transaction, run SQL, and do not commit. They do not decide whether a refund fits.
- `UNIQUE (requirement_id, idempotency_key)` on `payments` and on `refunds`, each partial, makes a second insert for that pair fail. Two connections retrying the same key on the same requirement produce one row. The same key on another requirement produces another row.
- Two connections refunding the same excess cannot both commit. The race test opens two connections to one file. It does not treat Node's single thread as the lock.
- Only a `succeeded` payment counts as captured. `processing` and `failed` do not create refundable balance. `complete` does not reserve twice. `cancel` releases the reserve.

Not claimed: row locks across different requirements, a payment processor, original-instrument refunds, or auth.

## Further Improvements

1. Move the same transaction to Postgres and take `SELECT … FOR UPDATE` on the requirement row, so unrelated requirements stop sharing SQLite's single writer.
2. Write a materialized balance in that transaction and reconcile it against the derived figures. The derivation stays the source of truth.
3. Expire idempotency keys. The unique index otherwise grows without bound.
4. Add a processor and an instrument on the payment, and let a refund unwind that instrument. `domain_events`, written in the money transaction, is the outbox. The FIFO snapshot stays historical.
5. Put auth on the back office. After the invariant tests, not before.

## AI usage

Built in Cursor with Grok. The assistant was used to pressure-test the underspecified spec and to lay out HTTP, use cases, pure domain, and repositories. The calls in `DECISIONS.md` were kept after that pass, not taken from a "how should I model payments" prompt: the refundable balance is derived, a pending refund reserves the cap, `cancelled` exists because `pending` had no exit, and FIFO attribution is an issuance snapshot that an amount edit can make stale.

A stored running balance was rejected because an amount edit and a retried apply both make it lie. Auto-succeeding a payment on create was rejected because it hides the lifecycle the spec asks to enforce.

The check is the test suite: two connections refunding one excess, the same idempotency key on one requirement with a different body and on two requirements, close refused while a payment is `processing`, repeating `/processing` or `/close` returning 200 without a write, a patch that would push live refunds past the new excess, and the pure balance functions with no database.
