import type { AppErrorCode } from "@/lib/errors";

export type ApiErrorBody = {
  error: {
    code: AppErrorCode;
    message: string;
  };
};
