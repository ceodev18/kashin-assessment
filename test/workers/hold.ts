import { parentPort, workerData } from "node:worker_threads";
import { openDatabase } from "../../src/db/client.js";

const { dbPath, holdMs } = workerData as { dbPath: string; holdMs: number };
const db = openDatabase(dbPath);
db.exec("BEGIN IMMEDIATE");
parentPort?.postMessage("locked");
setTimeout(() => {
  db.exec("COMMIT");
  db.close();
}, holdMs);
