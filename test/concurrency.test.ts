import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, withImmediateTransaction } from "../src/db/client.js";
import { createRequirement } from "../src/application/requirements.js";
import { createPayment, transitionPayment } from "../src/application/payments.js";
import { listRefundsForRequirement } from "../src/repositories/refunds.js";

type WorkerResult = { ok: true; id: string; created: boolean } | { ok: false; status: number; code: string; message: string };

function runWorker(workerData: unknown): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./workers/call.ts", import.meta.url), {
      execArgv: ["--import", "tsx"],
      workerData,
    });
    worker.on("message", (message: WorkerResult) => resolve(message));
    worker.on("error", reject);
  });
}

describe("concurrency", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  it("does not let two refunds exceed the excess", async () => {
    const dir = mkdtempSync(join(tmpdir(), "minipay-race-"));
    dirs.push(dir);
    const dbPath = join(dir, "t.sqlite");
    const db = openDatabase(dbPath);
    const requirement = createRequirement(db, { customerReference: "c", currency: "EUR", amountMinor: 100 });
    const payment = createPayment(db, { requirementId: requirement.id, amountMinor: 150 });
    transitionPayment(db, payment.payment.id, "processing");
    transitionPayment(db, payment.payment.id, "succeeded");
    db.close();
    const [left, right] = await Promise.all([
      runWorker({ dbPath, op: "refund", requirementId: requirement.id, amountMinor: 50 }),
      runWorker({ dbPath, op: "refund", requirementId: requirement.id, amountMinor: 50 }),
    ]);
    const statuses = [left, right].map((result) => (result.ok ? 201 : result.status)).sort();
    expect(statuses).toEqual([201, 409]);
    expect([left, right].every((result) => result.ok || result.status !== 500)).toBe(true);
    const check = openDatabase(dbPath);
    const refunds = listRefundsForRequirement(check, requirement.id).filter((refund) => refund.status !== "cancelled");
    expect(refunds.reduce((sum, refund) => sum + refund.amountMinor, 0)).toBeLessThanOrEqual(50);
    check.close();
  });

  it("stores one row when the same payment key races", async () => {
    const dir = mkdtempSync(join(tmpdir(), "minipay-key-"));
    dirs.push(dir);
    const dbPath = join(dir, "t.sqlite");
    const db = openDatabase(dbPath);
    const requirement = createRequirement(db, { customerReference: "c", currency: "EUR", amountMinor: 100 });
    db.close();
    const [left, right] = await Promise.all([
      runWorker({ dbPath, op: "payment", requirementId: requirement.id, amountMinor: 20, idempotencyKey: "race" }),
      runWorker({ dbPath, op: "payment", requirementId: requirement.id, amountMinor: 20, idempotencyKey: "race" }),
    ]);
    expect(left.ok && right.ok).toBe(true);
    if (left.ok && right.ok) expect(left.id).toBe(right.id);
    const check = openDatabase(dbPath);
    const count = check.prepare("SELECT COUNT(*) AS n FROM payments").get() as { n: number };
    expect(Number(count.n)).toBe(1);
    check.close();
  });

  it("returns 503 when the write lock never frees", async () => {
    const dir = mkdtempSync(join(tmpdir(), "minipay-busy-"));
    dirs.push(dir);
    const dbPath = join(dir, "t.sqlite");
    const holder = openDatabase(dbPath, { busyTimeoutMs: 50 });
    holder.exec("BEGIN IMMEDIATE");
    const worker = new Worker(new URL("./workers/busy.ts", import.meta.url), {
      execArgv: ["--import", "tsx"],
      workerData: { dbPath },
    });
    const [message] = (await once(worker, "message")) as [{ status: number; code: string }];
    expect(message).toEqual({ status: 503, code: "database_busy" });
    holder.exec("ROLLBACK");
    holder.close();
    await once(worker, "exit");
  });

  it("retries a busy transaction and then commits", async () => {
    const dir = mkdtempSync(join(tmpdir(), "minipay-retry-"));
    dirs.push(dir);
    const dbPath = join(dir, "t.sqlite");
    const db = openDatabase(dbPath, { busyTimeoutMs: 500 });
    db.exec("CREATE TABLE IF NOT EXISTS marker (id INTEGER PRIMARY KEY)");
    const worker = new Worker(new URL("./workers/hold.ts", import.meta.url), {
      execArgv: ["--import", "tsx"],
      workerData: { dbPath, holdMs: 80 },
    });
    const [locked] = (await once(worker, "message")) as [string];
    expect(locked).toBe("locked");
    withImmediateTransaction(db, (tx) => {
      tx.prepare("INSERT INTO marker (id) VALUES (?)").run(1);
    });
    const row = db.prepare("SELECT COUNT(*) AS n FROM marker").get() as { n: number };
    expect(Number(row.n)).toBe(1);
    db.close();
    await once(worker, "exit");
  });
});
