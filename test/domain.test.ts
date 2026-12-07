import { describe, expect, it } from "vitest";
import {
  AllocationError,
  amountChangeAllowed,
  allocateFifo,
  assignedByPayment,
  currentAllocations,
  figures,
  liveRefunds,
  paymentExcesses,
  succeededPayments,
} from "../src/domain/balances.js";
import { AppError, conflict, databaseBusy, notFound, validation } from "../src/domain/errors.js";
import { newId } from "../src/domain/ids.js";
import { decideIdempotency } from "../src/domain/idempotency.js";
import {
  assertAmountMinor,
  assertCurrency,
  assertCustomerReference,
  assertIdempotencyKey,
  formatMajor,
  formatMinor,
  limitMajorInput,
  parseMajor,
  requestHash,
} from "../src/domain/money.js";
import { byCreated } from "../src/domain/order.js";
import { paymentMove, refundMove, requirementMove } from "../src/domain/transitions.js";
import type { PaymentRow, PaymentStatus, RefundRow, RefundStatus } from "../src/domain/types.js";
import { finishIdempotent } from "../src/application/idempotentSave.js";

describe("money", () => {
  it("accepts minor units and known currencies", () => {
    expect(assertAmountMinor(1)).toBe(1);
    expect(assertAmountMinor(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
    expect(assertCurrency("PEN")).toBe("PEN");
    expect(assertCurrency("EUR")).toBe("EUR");
    expect(assertCurrency("JPY")).toBe("JPY");
    expect(assertCustomerReference("a")).toBe("a");
    expect(assertCustomerReference("x".repeat(128))).toBe("x".repeat(128));
    expect(assertIdempotencyKey("k")).toBe("k");
    expect(assertIdempotencyKey("k".repeat(255))).toBe("k".repeat(255));
    expect(requestHash(10)).toBe(requestHash(10));
    expect(requestHash(10)).not.toBe(requestHash(11));
  });

  it("rejects bad amounts, currencies, and keys", () => {
    for (const value of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => assertAmountMinor(value)).toThrow(AppError);
    }
    for (const code of ["usd", "US", "XXX", ""]) expect(() => assertCurrency(code)).toThrow(AppError);
    expect(() => assertCustomerReference("")).toThrow(AppError);
    expect(() => assertCustomerReference("x".repeat(129))).toThrow(AppError);
    expect(() => assertIdempotencyKey("")).toThrow(AppError);
    expect(() => assertIdempotencyKey("k".repeat(256))).toThrow(AppError);
  });

  it("formats minor units", () => {
    expect(formatMinor(1050, "USD")).toBe("10.50 USD");
    expect(formatMinor(100, "USD")).toBe("1.00 USD");
    expect(formatMinor(100, "JPY")).toBe("100 JPY");
    expect(formatMinor(-5, "JPY")).toBe("-5 JPY");
    expect(formatMinor(-1050, "EUR")).toBe("-10.50 EUR");
    expect(formatMinor(1234, "KWD")).toBe("1.234 KWD");
    expect(formatMinor(1050, "XXX")).toBe("10.50 XXX");
    expect(formatMajor(1050, "EUR")).toBe("10.50");
    expect(formatMajor(100, "JPY")).toBe("100");
    expect(parseMajor("10.50", "EUR")).toBe(1050);
    expect(parseMajor("10,50", "EUR")).toBe(1050);
    expect(parseMajor("10", "EUR")).toBe(1000);
    expect(parseMajor("100", "JPY")).toBe(100);
    expect(parseMajor("1.234", "KWD")).toBe(1234);
    expect(() => parseMajor("10.555", "EUR")).toThrow(AppError);
    expect(() => parseMajor("10.0", "JPY")).toThrow(AppError);
    expect(() => parseMajor("abc", "EUR")).toThrow(AppError);
    expect(() => parseMajor("0", "EUR")).toThrow(AppError);
    expect(() => parseMajor("1", "XXX")).toThrow(AppError);
    expect(limitMajorInput("100.55555555", "PEN")).toBe("100.55");
    expect(limitMajorInput("100,55", "PEN")).toBe("100.55");
    expect(limitMajorInput("10.2.9a", "PEN")).toBe("10.29");
    expect(limitMajorInput("100.55", "JPY")).toBe("100");
    expect(limitMajorInput("10", "XXX")).toBe("");
  });
});

describe("order and transitions", () => {
  it("orders by time then id", () => {
    expect(byCreated({ createdAt: "a", id: "1" }, { createdAt: "b", id: "1" })).toBe(-1);
    expect(byCreated({ createdAt: "b", id: "1" }, { createdAt: "a", id: "1" })).toBe(1);
    expect(byCreated({ createdAt: "a", id: "1" }, { createdAt: "a", id: "2" })).toBe(-1);
    expect(byCreated({ createdAt: "a", id: "2" }, { createdAt: "a", id: "1" })).toBe(1);
    expect(byCreated({ createdAt: "a", id: "1" }, { createdAt: "a", id: "1" })).toBe(0);
  });

  it("allows only the documented moves and replays the current state", () => {
    const payments: PaymentStatus[] = ["created", "processing", "succeeded", "failed"];
    for (const from of payments) {
      for (const to of payments) {
        const move = paymentMove(from, to);
        if (from === to) expect(move).toBe("replay");
        else if (
          (from === "created" && to === "processing") ||
          (from === "processing" && (to === "succeeded" || to === "failed"))
        ) {
          expect(move).toBe("apply");
        } else expect(move).toBe("reject");
      }
    }
    const refunds: RefundStatus[] = ["pending", "completed", "cancelled"];
    for (const from of refunds) {
      for (const to of refunds) {
        const move = refundMove(from, to);
        if (from === to) expect(move).toBe("replay");
        else if (from === "pending" && (to === "completed" || to === "cancelled")) expect(move).toBe("apply");
        else expect(move).toBe("reject");
      }
    }
    expect(requirementMove("open", "open")).toBe("replay");
    expect(requirementMove("closed", "closed")).toBe("replay");
    expect(requirementMove("open", "closed")).toBe("apply");
    expect(requirementMove("closed", "open")).toBe("apply");
  });
});

describe("idempotency decision", () => {
  it("distinguishes a new key, a replay, and a conflicting body", () => {
    expect(decideIdempotency(undefined, "h")).toBe("fresh");
    expect(decideIdempotency("h", "h")).toBe("replay");
    expect(decideIdempotency("h", "other")).toBe("conflict");
    expect(decideIdempotency(null, "h")).toBe("conflict");
  });

  it("finishes an insert as created, replay, or conflict", () => {
    expect(finishIdempotent({ kind: "created" }, { id: "new" })).toEqual({ created: true, row: { id: "new" } });
    expect(finishIdempotent({ kind: "replay", row: { id: "old" } }, { id: "new" })).toEqual({
      created: false,
      row: { id: "old" },
    });
    expect(() => finishIdempotent({ kind: "conflict", row: { id: "old" } }, { id: "new" })).toThrow(AppError);
  });
});

describe("balances", () => {
  const pay = (id: string, amountMinor: number, status: PaymentStatus): PaymentRow => ({
    id,
    requirementId: "req",
    amountMinor,
    currency: "EUR",
    status,
    idempotencyKey: null,
    requestHash: null,
    createdAt: id,
    updatedAt: id,
  });
  const refund = (id: string, amountMinor: number, status: RefundStatus): RefundRow => ({
    id,
    requirementId: "req",
    amountMinor,
    currency: "EUR",
    status,
    idempotencyKey: null,
    requestHash: null,
    createdAt: id,
    updatedAt: id,
  });

  it("ignores unsettled payments and cancelled refunds", () => {
    const empty = figures(100, [], []);
    expect(empty).toMatchObject({ capturedMinor: 0, outstandingMinor: 100, refundableMinor: 0 });
    const pendingPay = figures(100, [pay("p", 40, "processing"), pay("f", 10, "failed")], []);
    expect(pendingPay.capturedMinor).toBe(0);
    const settled = figures(100, [pay("a", 40, "succeeded"), pay("b", 90, "succeeded")], [
      refund("r1", 20, "pending"),
      refund("r2", 5, "completed"),
      refund("r3", 7, "cancelled"),
    ]);
    expect(settled).toMatchObject({
      capturedMinor: 130,
      refundedMinor: 5,
      refundPendingMinor: 20,
      outstandingMinor: 0,
      refundableMinor: 5,
    });
    expect(succeededPayments([pay("a", 1, "created"), pay("b", 2, "succeeded")]).map((row) => row.id)).toEqual(["b"]);
    expect(liveRefunds([refund("a", 1, "cancelled"), refund("b", 1, "pending")]).map((row) => row.id)).toEqual(["b"]);
    const cap = Number.MAX_SAFE_INTEGER;
    expect(figures(1, [pay("a", cap, "succeeded")], []).capturedMinor).toBe(cap);
    expect(() => figures(1, [pay("a", cap, "succeeded"), pay("b", cap, "succeeded")], [])).toThrow(AppError);
    expect(() =>
      figures(1, [], [refund("r1", cap, "completed"), refund("r2", 1, "pending")]),
    ).toThrow(AppError);
    expect(() =>
      assignedByPayment(
        [refund("r1", cap, "pending"), refund("r2", 1, "completed")],
        [
          { refundId: "r1", paymentId: "p", amountMinor: cap },
          { refundId: "r2", paymentId: "p", amountMinor: 1 },
        ],
      ),
    ).toThrow(AppError);
  });

  it("guards an amount edit and allocates only live excess", () => {
    expect(amountChangeAllowed(130, 30, 70)).toBe(true);
    expect(amountChangeAllowed(130, 30, 110)).toBe(false);
    const excesses = paymentExcesses(100, [
      { id: "p1", amountMinor: 100 },
      { id: "p2", amountMinor: 30 },
      { id: "p3", amountMinor: 30 },
    ]);
    expect(excesses).toEqual([
      { paymentId: "p1", excessMinor: 0 },
      { paymentId: "p2", excessMinor: 30 },
      { paymentId: "p3", excessMinor: 30 },
    ]);
    expect(paymentExcesses(100, [{ id: "p1", amountMinor: 40 }])).toEqual([{ paymentId: "p1", excessMinor: 0 }]);
    const assigned = assignedByPayment(
      [refund("r1", 10, "pending"), refund("r2", 5, "completed"), refund("r3", 9, "cancelled")],
      [
        { refundId: "r1", paymentId: "p2", amountMinor: 10 },
        { refundId: "r2", paymentId: "p2", amountMinor: 5 },
        { refundId: "r3", paymentId: "p2", amountMinor: 9 },
      ],
    );
    expect(assigned.get("p2")).toBe(15);
    expect(
      allocateFifo(20, excesses, assigned).map((slice) => slice.paymentId),
    ).toEqual(["p2", "p3"]);
    expect(() => allocateFifo(100, excesses, assigned)).toThrow(AllocationError);
    const current = currentAllocations(120, [
      { id: "p1", amountMinor: 100 },
      { id: "p2", amountMinor: 30 },
      { id: "p3", amountMinor: 30 },
    ], [{ id: "r", amountMinor: 20 }]);
    expect(current.get("r")).toEqual([
      { paymentId: "p2", amountMinor: 10 },
      { paymentId: "p3", amountMinor: 10 },
    ]);
  });
});

describe("errors and ids", () => {
  it("builds stable error codes", () => {
    expect(validation("bad", { field: "amount" })).toMatchObject({ status: 400, code: "validation_error", details: { field: "amount" } });
    expect(validation("bad").details).toBeUndefined();
    expect(notFound("missing")).toMatchObject({ status: 404, code: "not_found" });
    expect(conflict("invariant_violation", "no", { left: 1 })).toMatchObject({ status: 409, details: { left: 1 } });
    expect(conflict("x", "y").details).toBeUndefined();
    expect(databaseBusy()).toMatchObject({ status: 503, code: "database_busy" });
    expect(newId("req").startsWith("req_")).toBe(true);
  });
});
