import { describe, expect, it } from "vitest";
import { AppError, toErrorResponseBody } from "./errors";

describe("AppError", () => {
  it("maps NOT_CONFIGURED to 503", () => {
    const error = new AppError("NOT_CONFIGURED", "missing");
    expect(error.status).toBe(503);
    expect(toErrorResponseBody(error)).toEqual({
      error: { code: "NOT_CONFIGURED", message: "missing" },
    });
  });

  it("hides unexpected error details", () => {
    expect(toErrorResponseBody(new Error("secret"))).toEqual({
      error: {
        code: "INTERNAL",
        message: "An unexpected error occurred.",
      },
    });
  });
});
