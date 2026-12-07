import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { AppError } from "../domain/errors.js";

export type ErrorBody = { error: { code: string; message: string; details?: unknown } };

export function errorResponse(err: unknown): { status: number; body: ErrorBody } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
    };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: "validation_error",
          message: "Request validation failed",
          details: err.issues.map((issue) => ({ path: issue.path, message: issue.message })),
        },
      },
    };
  }
  const parsed = fastifyBodyError(err);
  if (parsed) return { status: parsed.status, body: { error: { code: parsed.code, message: parsed.message } } };
  const statusCode = typeof err === "object" && err !== null && "statusCode" in err ? Number((err as { statusCode: number }).statusCode) : 0;
  if (statusCode === 413) {
    return { status: 413, body: { error: { code: "payload_too_large", message: "Request body is too large" } } };
  }
  return { status: 500, body: { error: { code: "internal_error", message: "Internal error" } } };
}

function fastifyBodyError(err: unknown): { status: number; code: string; message: string } | undefined {
  if (typeof err !== "object" || err === null || !("code" in err) || typeof err.code !== "string") return undefined;
  if (err.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
    return { status: 415, code: "unsupported_media_type", message: "Unsupported media type" };
  }
  if (err.code === "FST_ERR_CTP_INVALID_JSON_BODY" || err.code === "FST_ERR_CTP_EMPTY_JSON_BODY") {
    return { status: 400, code: "invalid_json", message: "Request body is not valid JSON" };
  }
  if (err.code === "FST_ERR_CTP_INVALID_CONTENT_LENGTH") {
    return { status: 400, code: "invalid_body", message: "Request body could not be parsed" };
  }
  return undefined;
}

export function errorHandler(err: FastifyError, request: FastifyRequest, reply: FastifyReply): void {
  const mapped = errorResponse(err);
  if (mapped.status === 500) request.log.error(err);
  void reply.status(mapped.status).send(mapped.body);
}
