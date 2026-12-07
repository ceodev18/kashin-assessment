import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { errorResponse } from "../src/http/errors.js";
import { AppError } from "../src/domain/errors.js";

describe("error response", () => {
  it("hides unexpected failures and keeps known ones", () => {
    const appError = new AppError(409, "invariant_violation", "no", { left: 1 });
    expect(errorResponse(appError).body.error.details).toEqual({ left: 1 });
    expect(errorResponse(new AppError(404, "not_found", "missing")).body.error).toEqual({
      code: "not_found",
      message: "missing",
    });
    const zod = new ZodError([]);
    expect(errorResponse(zod).status).toBe(400);
    expect(errorResponse({ statusCode: 413 }).status).toBe(413);
    expect(errorResponse({ code: "FST_ERR_CTP_INVALID_JSON_BODY", statusCode: 400 })).toEqual({
      status: 400,
      body: { error: { code: "invalid_json", message: "Request body is not valid JSON" } },
    });
    expect(errorResponse({ code: "FST_ERR_CTP_EMPTY_JSON_BODY", statusCode: 400 }).status).toBe(400);
    expect(errorResponse({ code: "FST_ERR_CTP_INVALID_CONTENT_LENGTH", statusCode: 400 })).toEqual({
      status: 400,
      body: { error: { code: "invalid_body", message: "Request body could not be parsed" } },
    });
    expect(errorResponse({ code: "FST_ERR_CTP_INVALID_MEDIA_TYPE", statusCode: 415 })).toEqual({
      status: 415,
      body: { error: { code: "unsupported_media_type", message: "Unsupported media type" } },
    });
    const internal = new Error("secret stack");
    const body = errorResponse(internal);
    expect(body).toEqual({ status: 500, body: { error: { code: "internal_error", message: "Internal error" } } });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(errorResponse("nope").status).toBe(500);
  });
});
