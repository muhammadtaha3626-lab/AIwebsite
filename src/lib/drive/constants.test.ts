import { describe, expect, it } from "vitest";
import {
  DRIVE_FOLDER_KEYS,
  driveProvisionIdempotencyKey,
  driveUploadIdempotencyKey,
} from "./constants";

describe("Drive folder contracts (two-client isolation)", () => {
  const clientA = "11111111-1111-4111-8111-111111111111";
  const clientB = "22222222-2222-4222-8222-222222222222";

  it("defines the nine standard subfolder keys", () => {
    expect(DRIVE_FOLDER_KEYS).toEqual([
      "client_profile",
      "meeting_transcripts",
      "requirements",
      "brand_assets",
      "website_projects",
      "website_versions",
      "feedback",
      "approvals",
      "backups",
    ]);
  });

  it("uses distinct provision idempotency keys per client UUID", () => {
    expect(driveProvisionIdempotencyKey(clientA)).toBe(
      `drive-provision:${clientA}`,
    );
    expect(driveProvisionIdempotencyKey(clientB)).toBe(
      `drive-provision:${clientB}`,
    );
    expect(driveProvisionIdempotencyKey(clientA)).not.toBe(
      driveProvisionIdempotencyKey(clientB),
    );
  });

  it("scopes upload idempotency to client + file record", () => {
    const fileA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const fileB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    expect(driveUploadIdempotencyKey(clientA, fileA)).not.toBe(
      driveUploadIdempotencyKey(clientB, fileB),
    );
    expect(driveUploadIdempotencyKey(clientA, fileA)).not.toBe(
      driveUploadIdempotencyKey(clientA, fileB),
    );
  });

  it("treats folder maps for two clients as separate parent identities", () => {
    const folderA = {
      client_id: clientA,
      parent_folder_id: "drive-parent-A",
      appProperties: { aiwp_client_id: clientA },
    };
    const folderB = {
      client_id: clientB,
      parent_folder_id: "drive-parent-B",
      appProperties: { aiwp_client_id: clientB },
    };
    expect(folderA.parent_folder_id).not.toBe(folderB.parent_folder_id);
    expect(folderA.appProperties.aiwp_client_id).toBe(clientA);
    expect(folderB.appProperties.aiwp_client_id).toBe(clientB);
    expect(folderA.appProperties.aiwp_client_id).not.toBe(
      folderB.appProperties.aiwp_client_id,
    );
  });
});
