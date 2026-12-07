import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, toErrorResponseBody } from "@/lib/errors";

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { status: 200, ...init });
}

export function jsonError(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: error.issues[0]?.message ?? "Validation failed",
        },
      },
      { status: 400 },
    );
  }

  const body = toErrorResponseBody(error);
  const status = error instanceof AppError ? error.status : 500;
  return NextResponse.json(body, { status });
}
