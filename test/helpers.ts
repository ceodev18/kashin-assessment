import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { openDatabase, type Tx } from "../src/db/client.js";

export type TestApp = {
  app: FastifyInstance;
  db: Tx;
  close: () => Promise<void>;
};

export async function makeApp(options?: { busyTimeoutMs?: number }): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), "minipay-"));
  const db = openDatabase(join(dir, "t.sqlite"), options);
  const app = await buildApp({ db, logger: false });
  return {
    app,
    db,
    async close() {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function json(
  app: FastifyInstance,
  method: "GET" | "POST" | "PATCH",
  url: string,
  body?: Record<string, unknown>,
  headers?: Record<string, string>,
) {
  const response = await app.inject({ method, url, payload: body, headers });
  const text = response.body;
  return { status: response.statusCode, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
}

export async function createRequirement(app: FastifyInstance, amountMinor = 100, currency = "EUR", customerReference = "cust") {
  return json(app, "POST", "/requirements", { customerReference, currency, amountMinor });
}
