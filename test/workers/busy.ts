import { parentPort, workerData } from "node:worker_threads";
import { openDatabase, withImmediateTransaction } from "../../src/db/client.js";
import { AppError } from "../../src/domain/errors.js";

const { dbPath } = workerData as { dbPath: string };

try {
  const db = openDatabase(dbPath, { busyTimeoutMs: 40 });
  withImmediateTransaction(db, () => undefined, 2);
  parentPort?.postMessage({ status: 200, code: "ok" });
  db.close();
} catch (err) {
  if (err instanceof AppError) parentPort?.postMessage({ status: err.status, code: err.code });
  else parentPort?.postMessage({ status: 500, code: "internal_error" });
}
