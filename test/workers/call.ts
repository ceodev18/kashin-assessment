import { parentPort, workerData } from "node:worker_threads";
import { createPayment } from "../../src/application/payments.js";
import { createRefund } from "../../src/application/refunds.js";
import { openDatabase } from "../../src/db/client.js";
import { AppError } from "../../src/domain/errors.js";

const data = workerData as {
  dbPath: string;
  op: "refund" | "payment";
  requirementId: string;
  amountMinor: number;
  idempotencyKey?: string;
};

try {
  const db = openDatabase(data.dbPath);
  if (data.op === "refund") {
    const result = createRefund(db, {
      requirementId: data.requirementId,
      amountMinor: data.amountMinor,
      idempotencyKey: data.idempotencyKey,
    });
    parentPort?.postMessage({ ok: true, id: result.refund.id, created: result.created });
  } else {
    const result = createPayment(db, {
      requirementId: data.requirementId,
      amountMinor: data.amountMinor,
      idempotencyKey: data.idempotencyKey,
    });
    parentPort?.postMessage({ ok: true, id: result.payment.id, created: result.created });
  }
  db.close();
} catch (err) {
  if (err instanceof AppError) parentPort?.postMessage({ ok: false, status: err.status, code: err.code, message: err.message });
  else parentPort?.postMessage({ ok: false, status: 500, code: "internal_error", message: err instanceof Error ? err.message : "error" });
}
