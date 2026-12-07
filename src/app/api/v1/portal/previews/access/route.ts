import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { redeemStagingPreviewToken } from "@/services/portal/portalService";

/**
 * Redeems a time-limited staging preview token.
 * Prevents public access to confidential previews without a grant.
 */
export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token");
    if (!token) {
      throw new AppError("BAD_REQUEST", "token is required.");
    }
    const redeemed = await redeemStagingPreviewToken(token);
    return NextResponse.redirect(redeemed.previewUrl, { status: 302 });
  } catch (error) {
    return jsonError(error);
  }
}
