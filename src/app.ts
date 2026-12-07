import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { errorHandler } from "./http/errors.js";
import { registerRoutes } from "./http/routes.js";

export async function buildApp(options: { db: DatabaseSync; logger?: boolean }): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 });
  app.setErrorHandler(errorHandler);
  registerRoutes(app, options.db);
  const dist = resolve("ui/dist");
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist });
  }
  app.setNotFoundHandler((_request, reply) => {
    void reply.status(404).send({ error: { code: "not_found", message: "Not found" } });
  });
  return app;
}
