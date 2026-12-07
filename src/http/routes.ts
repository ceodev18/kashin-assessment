import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { ZodError } from "zod";
import {
  createPayment,
  getPaymentView,
  listPaymentViews,
  transitionPayment,
} from "../application/payments.js";
import { createRefund, getRefundView, listRefundViews, transitionRefund } from "../application/refunds.js";
import { getLedger } from "../application/ledger.js";
import {
  createRequirement,
  getRequirementView,
  listRequirementViews,
  patchRequirementAmount,
  setRequirementStatus,
} from "../application/requirements.js";
import type { PaymentStatus, RefundStatus, RequirementStatus } from "../domain/types.js";
import {
  createMoneySchema,
  createRequirementSchema,
  encodeCursor,
  idempotencyKey,
  oneQuery,
  optionalEnum,
  parseCursor,
  parseLimit,
  patchRequirementSchema,
  paymentStatusSchema,
  refundStatusSchema,
  requirementStatusSchema,
} from "./query.js";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (err) {
    if (err instanceof ZodError) throw err;
    throw err;
  }
}

function cursorBody(cursor: { createdAt: string; id: string } | null): string | null {
  return cursor ? encodeCursor(cursor) : null;
}

export function registerRoutes(app: FastifyInstance, db: DatabaseSync): void {
  app.get("/health", async () => ({ ok: true }));

  app.post("/requirements", async (request, reply) => {
    const body = parse(createRequirementSchema, request.body);
    const created = createRequirement(db, body);
    return reply.status(201).send(created);
  });

  app.get("/requirements", async (request) => {
    const query = request.query as Record<string, unknown>;
    const page = listRequirementViews(db, {
      status: optionalEnum(oneQuery(query.status, "status"), requirementStatusSchema, "status"),
      customerReference: oneQuery(query.customerReference, "customerReference") ?? null,
      cursor: parseCursor(oneQuery(query.cursor, "cursor")),
      limit: parseLimit(oneQuery(query.limit, "limit")),
    });
    return { items: page.items, nextCursor: cursorBody(page.nextCursor) };
  });

  app.get("/requirements/:id", async (request) => {
    const { id } = request.params as { id: string };
    return getRequirementView(db, id);
  });

  app.patch("/requirements/:id", async (request) => {
    const { id } = request.params as { id: string };
    const body = parse(patchRequirementSchema, request.body);
    return patchRequirementAmount(db, id, body.amountMinor);
  });

  app.post("/requirements/:id/close", async (request) => {
    const { id } = request.params as { id: string };
    return setRequirementStatus(db, id, "closed" satisfies RequirementStatus);
  });

  app.post("/requirements/:id/reopen", async (request) => {
    const { id } = request.params as { id: string };
    return setRequirementStatus(db, id, "open");
  });

  app.get("/requirements/:id/ledger", async (request) => {
    const { id } = request.params as { id: string };
    return getLedger(db, id);
  });

  app.post("/requirements/:id/payments", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = parse(createMoneySchema, request.body);
    const result = createPayment(db, {
      requirementId: id,
      amountMinor: body.amountMinor,
      idempotencyKey: idempotencyKey(request.headers["idempotency-key"]),
    });
    return reply.status(result.created ? 201 : 200).send(result.payment);
  });

  app.post("/requirements/:id/refunds", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = parse(createMoneySchema, request.body);
    const result = createRefund(db, {
      requirementId: id,
      amountMinor: body.amountMinor,
      idempotencyKey: idempotencyKey(request.headers["idempotency-key"]),
    });
    return reply.status(result.created ? 201 : 200).send(result.refund);
  });

  app.get("/payments", async (request) => {
    const query = request.query as Record<string, unknown>;
    const page = listPaymentViews(db, {
      status: optionalEnum(oneQuery(query.status, "status"), paymentStatusSchema, "status"),
      requirementId: oneQuery(query.requirementId, "requirementId") ?? null,
      cursor: parseCursor(oneQuery(query.cursor, "cursor")),
      limit: parseLimit(oneQuery(query.limit, "limit")),
    });
    return { items: page.items, nextCursor: cursorBody(page.nextCursor) };
  });

  app.get("/payments/:id", async (request) => {
    const { id } = request.params as { id: string };
    return getPaymentView(db, id);
  });

  app.post("/payments/:id/processing", async (request) => transition(request, "processing"));
  app.post("/payments/:id/succeed", async (request) => transition(request, "succeeded"));
  app.post("/payments/:id/fail", async (request) => transition(request, "failed"));

  app.get("/refunds", async (request) => {
    const query = request.query as Record<string, unknown>;
    const page = listRefundViews(db, {
      status: optionalEnum(oneQuery(query.status, "status"), refundStatusSchema, "status"),
      requirementId: oneQuery(query.requirementId, "requirementId") ?? null,
      cursor: parseCursor(oneQuery(query.cursor, "cursor")),
      limit: parseLimit(oneQuery(query.limit, "limit")),
    });
    return { items: page.items, nextCursor: cursorBody(page.nextCursor) };
  });

  app.get("/refunds/:id", async (request) => {
    const { id } = request.params as { id: string };
    return getRefundView(db, id);
  });

  app.post("/refunds/:id/complete", async (request) => transitionRefundRoute(request, "completed"));
  app.post("/refunds/:id/cancel", async (request) => transitionRefundRoute(request, "cancelled"));

  function transition(request: { params: unknown }, to: PaymentStatus) {
    const { id } = request.params as { id: string };
    return transitionPayment(db, id, to);
  }

  function transitionRefundRoute(request: { params: unknown }, to: RefundStatus) {
    const { id } = request.params as { id: string };
    return transitionRefund(db, id, to);
  }
}
