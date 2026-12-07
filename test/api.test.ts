import { afterEach, describe, expect, it } from "vitest";
import { allocateFifo, paymentExcesses } from "../src/domain/balances.js";
import { listEvents } from "../src/repositories/events.js";
import { createRequirement, json, makeApp, type TestApp } from "./helpers.js";

let ctx: TestApp | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

async function boot(): Promise<TestApp> {
  ctx = await makeApp();
  return ctx;
}

async function pay(app: TestApp["app"], requirementId: string, amountMinor: number, key?: string) {
  return json(app, "POST", `/requirements/${requirementId}/payments`, { amountMinor }, key ? { "idempotency-key": key } : undefined);
}

async function succeed(app: TestApp["app"], requirementId: string, amountMinor: number) {
  const created = await pay(app, requirementId, amountMinor);
  const id = (created.body as { id: string }).id;
  expect((await json(app, "POST", `/payments/${id}/processing`)).status).toBe(200);
  expect((await json(app, "POST", `/payments/${id}/succeed`)).status).toBe(200);
  return id;
}

describe("requirements", () => {
  it("creates, filters, pages, and rejects bad input", async () => {
    const { app } = await boot();
    expect((await json(app, "GET", "/health")).body).toEqual({ ok: true });
    const created = await createRequirement(app, 100, "EUR", "cust ' OR 1=1");
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      customerReference: "cust ' OR 1=1",
      amountMinor: 100,
      status: "open",
      capturedMinor: 0,
      outstandingMinor: 100,
      refundableMinor: 0,
    });
    const id = (created.body as { id: string }).id;
    expect((await json(app, "GET", `/requirements/${id}`)).status).toBe(200);
    expect((await json(app, "GET", "/requirements/missing")).status).toBe(404);
    expect((await json(app, "POST", "/requirements", { customerReference: "a", currency: "EUR", amountMinor: 1, extra: true })).status).toBe(400);
    expect((await json(app, "POST", "/requirements", { customerReference: "a", currency: "XXX", amountMinor: 1 })).status).toBe(400);
    expect((await json(app, "POST", "/requirements", { customerReference: "a", currency: "EUR", amountMinor: 1.5 })).status).toBe(400);
    expect((await json(app, "POST", "/requirements", { customerReference: "a", currency: "JPY", amountMinor: 0 })).status).toBe(400);
    expect((await json(app, "GET", "/requirements?status=nope")).status).toBe(400);
    expect((await json(app, "GET", "/requirements?limit=0")).status).toBe(400);
    expect((await json(app, "GET", "/requirements?limit=101")).status).toBe(400);
    expect((await json(app, "GET", "/requirements?cursor=%%%")).status).toBe(400);
    const listed = await json(app, "GET", "/requirements?status=open&customerReference=" + encodeURIComponent("cust ' OR 1=1"));
    expect((listed.body as { items: { id: string }[] }).items).toHaveLength(1);
    await createRequirement(app, 5, "EUR", "other");
    await createRequirement(app, 6, "EUR", "third");
    const seen = new Set<string>();
    let cursor: string | null = null;
    for (let i = 0; i < 5; i += 1) {
      const page = await json(app, "GET", `/requirements?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      const body = page.body as { items: { id: string }[]; nextCursor: string | null };
      for (const item of body.items) seen.add(item.id);
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    expect(seen.size).toBe(3);
    expect((await json(app, "GET", "/INTERNAL-MODEL.md")).status).toBe(404);
  });

  it("edits the amount only when live refunds still fit", async () => {
    const { app } = await boot();
    const id = ((await createRequirement(app)).body as { id: string }).id;
    await succeed(app, id, 100);
    const lowered = await json(app, "PATCH", `/requirements/${id}`, { amountMinor: 70 });
    expect(lowered.status).toBe(200);
    expect(lowered.body).toMatchObject({ amountMinor: 70, refundableMinor: 30, status: "open" });
    await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 30 });
    const blocked = await json(app, "PATCH", `/requirements/${id}`, { amountMinor: 110 });
    expect(blocked.status).toBe(409);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ amountMinor: 70 });
  });
});

describe("payments and refunds", () => {
  it("counts only succeeded payments and enforces transitions", async () => {
    const { app, db } = await boot();
    const id = ((await createRequirement(app)).body as { id: string }).id;
    const created = await pay(app, id, 40);
    const paymentId = (created.body as { id: string }).id;
    expect(created.status).toBe(201);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ refundableMinor: 0, capturedMinor: 0 });
    expect((await json(app, "POST", `/payments/${paymentId}/succeed`)).status).toBe(409);
    expect((await json(app, "POST", `/payments/${paymentId}/processing`)).status).toBe(200);
    expect((await json(app, "POST", `/payments/${paymentId}/processing`)).status).toBe(200);
    const eventsAfterReplay = listEvents(db, "payment", paymentId).length;
    expect((await json(app, "POST", `/payments/${paymentId}/processing`)).status).toBe(200);
    expect(listEvents(db, "payment", paymentId)).toHaveLength(eventsAfterReplay);
    expect((await json(app, "POST", `/requirements/${id}/close`)).status).toBe(409);
    expect((await json(app, "POST", `/payments/${paymentId}/fail`)).status).toBe(200);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ capturedMinor: 0, refundableMinor: 0 });
    expect((await json(app, "POST", `/payments/${paymentId}/fail`)).status).toBe(200);
    expect((await json(app, "POST", `/payments/${paymentId}/succeed`)).status).toBe(409);
    const second = await succeed(app, id, 150);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ capturedMinor: 150, refundableMinor: 50, outstandingMinor: 0 });
    expect((await json(app, "POST", `/payments/${second}/succeed`)).status).toBe(200);
    expect((await json(app, "GET", `/payments/${second}`)).status).toBe(200);
    expect((await json(app, "GET", "/payments/missing")).status).toBe(404);
    const listed = await json(app, "GET", `/payments?requirementId=${id}&status=succeeded`);
    expect((listed.body as { items: unknown[] }).items).toHaveLength(1);
  });

  it("keeps idempotent creates on the same requirement", async () => {
    const { app } = await boot();
    const first = ((await createRequirement(app, 100, "EUR", "a")).body as { id: string }).id;
    const second = ((await createRequirement(app, 100, "EUR", "b")).body as { id: string }).id;
    const created = await pay(app, first, 25, "same");
    expect(created.status).toBe(201);
    const replay = await pay(app, first, 25, "same");
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ id: (created.body as { id: string }).id });
    expect((await pay(app, first, 26, "same")).status).toBe(409);
    const other = await pay(app, second, 25, "same");
    expect(other.status).toBe(201);
    expect((other.body as { id: string }).id).not.toBe((created.body as { id: string }).id);
    expect((await json(app, "POST", `/requirements/${first}/payments`, { amountMinor: 1 }, { "idempotency-key": "" })).status).toBe(400);
  });

  it("reserves refundable balance and releases it on cancel", async () => {
    const { app } = await boot();
    const id = ((await createRequirement(app)).body as { id: string }).id;
    await succeed(app, id, 130);
    const first = await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 20 }, { "idempotency-key": "r1" });
    expect(first.status).toBe(201);
    const refundId = (first.body as { id: string }).id;
    expect((await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 20 }, { "idempotency-key": "r1" })).status).toBe(200);
    expect((await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 21 }, { "idempotency-key": "r1" })).status).toBe(409);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ refundableMinor: 10, refundPendingMinor: 20 });
    expect((await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 15 })).status).toBe(409);
    expect((await json(app, "GET", `/refunds?requirementId=${id}&status=pending`)).body).toMatchObject({
      items: [expect.objectContaining({ id: refundId })],
    });
    expect((await json(app, "POST", `/refunds/${refundId}/cancel`)).status).toBe(200);
    expect((await json(app, "POST", `/refunds/${refundId}/cancel`)).status).toBe(200);
    expect((await json(app, "POST", `/refunds/${refundId}/complete`)).status).toBe(409);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({ refundableMinor: 30, refundPendingMinor: 0 });
    const again = await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 30 });
    expect(again.status).toBe(201);
    const againId = (again.body as { id: string }).id;
    expect((await json(app, "POST", `/refunds/${againId}/complete`)).status).toBe(200);
    expect((await json(app, "POST", `/refunds/${againId}/complete`)).status).toBe(200);
    expect((await json(app, "GET", `/requirements/${id}`)).body).toMatchObject({
      refundableMinor: 0,
      refundedMinor: 30,
      refundPendingMinor: 0,
    });
    expect((await json(app, "GET", `/refunds/${againId}`)).status).toBe(200);
    expect((await json(app, "GET", "/refunds/missing")).status).toBe(404);
    const ledger = await json(app, "GET", `/requirements/${id}/ledger`);
    const refunds = (ledger.body as { refunds: { id: string; issuanceAllocations: unknown[]; currentAllocations: unknown[] }[] }).refunds;
    const cancelled = refunds.find((refund) => refund.id === refundId);
    expect(cancelled?.issuanceAllocations).toEqual([{ paymentId: expect.any(String), amountMinor: 20 }]);
    expect(cancelled?.currentAllocations).toEqual([]);
  });

  it("shows issuance and the current walk when the amount changes", async () => {
    const { app } = await boot();
    const id = ((await createRequirement(app, 100)).body as { id: string }).id;
    const p1 = await succeed(app, id, 100);
    const p2 = await succeed(app, id, 30);
    const p3 = await succeed(app, id, 30);
    const refund = await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 20 });
    expect((refund.body as { issuanceAllocations: { paymentId: string; amountMinor: number }[] }).issuanceAllocations).toEqual([
      { paymentId: expect.any(String), amountMinor: expect.any(Number) },
    ]);
    expect((await json(app, "PATCH", `/requirements/${id}`, { amountMinor: 120 })).status).toBe(200);
    const ledger = (await json(app, "GET", `/requirements/${id}/ledger`)).body as {
      payments: { id: string; amountMinor: number; status: string }[];
      refunds: { issuanceAllocations: { paymentId: string; amountMinor: number }[]; currentAllocations: { paymentId: string; amountMinor: number }[] }[];
    };
    const succeeded = ledger.payments.filter((payment) => payment.status === "succeeded");
    const expected = allocateFifo(20, paymentExcesses(120, succeeded), new Map());
    expect(ledger.refunds[0]?.currentAllocations).toEqual(expected);
    expect(ledger.refunds[0]?.issuanceAllocations.reduce((sum, slice) => sum + slice.amountMinor, 0)).toBe(20);
    expect([p1, p2, p3]).toEqual(expect.arrayContaining(succeeded.map((payment) => payment.id)));
  });

  it("lists issuance allocations in payment order", async () => {
    const { app } = await boot();
    const id = ((await createRequirement(app, 100)).body as { id: string }).id;
    await succeed(app, id, 100);
    const second = await succeed(app, id, 30);
    const third = await succeed(app, id, 30);
    const refund = await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 40 });
    expect(refund.status).toBe(201);
    expect((refund.body as { issuanceAllocations: { paymentId: string; amountMinor: number }[] }).issuanceAllocations).toEqual([
      { paymentId: second, amountMinor: 30 },
      { paymentId: third, amountMinor: 10 },
    ]);
    const ledger = (await json(app, "GET", `/requirements/${id}/ledger`)).body as {
      refunds: { issuanceAllocations: { paymentId: string; amountMinor: number }[] }[];
    };
    expect(ledger.refunds[0]?.issuanceAllocations).toEqual([
      { paymentId: second, amountMinor: 30 },
      { paymentId: third, amountMinor: 10 },
    ]);
  });

  it("closes only when no payment is in flight and still refunds", async () => {
    const { app, db } = await boot();
    const id = ((await createRequirement(app)).body as { id: string }).id;
    const paymentId = ((await pay(app, id, 110)).body as { id: string }).id;
    await json(app, "POST", `/payments/${paymentId}/processing`);
    db.prepare("UPDATE requirements SET status = 'closed' WHERE id = ?").run(id);
    expect((await json(app, "POST", `/payments/${paymentId}/succeed`)).status).toBe(409);
    db.prepare("UPDATE requirements SET status = 'open' WHERE id = ?").run(id);
    await json(app, "POST", `/payments/${paymentId}/succeed`);
    expect((await json(app, "POST", `/requirements/${id}/close`)).status).toBe(200);
    expect((await json(app, "POST", `/requirements/${id}/close`)).status).toBe(200);
    expect((await json(app, "POST", `/payments/${paymentId}/succeed`)).status).toBe(200);
    expect((await pay(app, id, 5)).status).toBe(409);
    const refund = await json(app, "POST", `/requirements/${id}/refunds`, { amountMinor: 10 });
    expect(refund.status).toBe(201);
    expect((await json(app, "POST", `/requirements/${id}/reopen`)).status).toBe(200);
    expect((await json(app, "POST", `/requirements/${id}/reopen`)).status).toBe(200);
  });

  it("rejects an oversized body", async () => {
    const { app } = await boot();
    const response = await app.inject({
      method: "POST",
      url: "/requirements",
      headers: { "content-type": "application/json" },
      payload: `{"customerReference":"${"a".repeat(20_000)}","currency":"EUR","amountMinor":1}`,
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: { code: "payload_too_large", message: "Request body is too large" } });
    expect(response.body).not.toContain("stack");
  });

  it("rejects malformed JSON and an unsupported content type", async () => {
    const { app } = await boot();
    const malformed = await app.inject({
      method: "POST",
      url: "/requirements",
      headers: { "content-type": "application/json" },
      payload: "{",
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toEqual({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
    expect(malformed.body).not.toContain("SyntaxError");
    const media = await app.inject({
      method: "POST",
      url: "/requirements",
      headers: { "content-type": "application/xml" },
      payload: "<amount>1</amount>",
    });
    expect(media.statusCode).toBe(415);
    expect(media.json()).toEqual({ error: { code: "unsupported_media_type", message: "Unsupported media type" } });
  });
});
