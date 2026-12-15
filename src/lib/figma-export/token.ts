import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";

export const EXPORT_TOKEN_TTL_MS = 15 * 60 * 1000;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ExportTokenPayload = {
  v: 1;
  conceptId: string;
  exp: number;
  uid: string;
};

export function assertExportSecret(secret: string | undefined): string {
  if (!secret || secret.length < 16) {
    throw new AppError(
      "NOT_CONFIGURED",
      "Figma export is not configured. Set FIGMA_EXPORT_SECRET or N8N_WEBHOOK_HMAC_SECRET.",
    );
  }
  return secret;
}

export function exportSecret(): string {
  return assertExportSecret(
    process.env.FIGMA_EXPORT_SECRET || process.env.N8N_WEBHOOK_HMAC_SECRET,
  );
}

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function signExportToken(
  payload: ExportTokenPayload,
  secret: string,
): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function verifyExportToken(
  token: string,
  secret: string,
  now = Date.now(),
): ExportTokenPayload {
  const invalid = new AppError(
    "UNAUTHORIZED",
    "Export token is invalid or expired.",
  );
  if (!token || token.length > 4000) throw invalid;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw invalid;
  const expected = sign(parts[0], secret);
  const given = Buffer.from(parts[1]);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    throw invalid;
  }
  let payload: ExportTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw invalid;
  }
  if (
    !payload ||
    payload.v !== 1 ||
    typeof payload.conceptId !== "string" ||
    typeof payload.exp !== "number" ||
    typeof payload.uid !== "string" ||
    !UUID.test(payload.conceptId)
  ) {
    throw invalid;
  }
  if (payload.exp <= now) {
    throw new AppError(
      "UNAUTHORIZED",
      "This export token has expired. Create a new export from the dashboard.",
    );
  }
  return payload;
}
