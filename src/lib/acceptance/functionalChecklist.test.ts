import { describe, expect, it } from "vitest";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { BACKUP_TYPES } from "@/lib/backups/types";
import { LIFECYCLE_STATUSES } from "@/lib/qa/checks";
import { isAgencyInternalPath } from "@/lib/auth/roles";

/**
 * Phase 17 functional acceptance mapping (implementation presence).
 * Live credential scenarios remain "awaiting live credentials" in ACCEPTANCE_REPORT.md.
 */
const workflowDir = path.resolve(process.cwd(), "n8n/workflows");

function hasWorkflow(file: string) {
  return existsSync(path.join(workflowDir, file));
}

describe("Phase 17 functional checklist (implementation anchors)", () => {
  it("has all 49 n8n workflows 00–48", () => {
    const files = readdirSync(workflowDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBe(49);
  });

  const scenarios: Array<{ id: number; name: string; assert: () => void }> = [
    {
      id: 1,
      name: "New client registration",
      assert: () => expect(hasWorkflow("03-client-registration.json")).toBe(true),
    },
    {
      id: 2,
      name: "Permanent Google Drive folder creation",
      assert: () =>
        expect(hasWorkflow("04-google-drive-provisioning.json")).toBe(true),
    },
    {
      id: 3,
      name: "Returning client folder reuse",
      assert: () =>
        expect(hasWorkflow("07-google-drive-reconciliation.json")).toBe(true),
    },
    {
      id: 4,
      name: "Client email change",
      assert: () =>
        expect(
          existsSync(
            path.resolve(process.cwd(), "src/lib/clients/email.ts"),
          ),
        ).toBe(true),
    },
    {
      id: 5,
      name: "Manual transcript upload",
      assert: () =>
        expect(hasWorkflow("08-manual-transcript-intake.json")).toBe(true),
    },
    {
      id: 6,
      name: "Automatic transcript retrieval where configured",
      assert: () => {
        expect(hasWorkflow("09-google-meet-transcript.json")).toBe(true);
        expect(hasWorkflow("10-zoom-transcript.json")).toBe(true);
        expect(hasWorkflow("11-teams-transcript.json")).toBe(true);
      },
    },
    {
      id: 7,
      name: "Continuous requirement analysis",
      assert: () =>
        expect(hasWorkflow("13-ai-requirement-analysis.json")).toBe(true),
    },
    {
      id: 8,
      name: "GPT website generation",
      assert: () => expect(hasWorkflow("17-openai-generation.json")).toBe(true),
    },
    {
      id: 9,
      name: "Gemini website generation",
      assert: () => expect(hasWorkflow("18-gemini-generation.json")).toBe(true),
    },
    {
      id: 10,
      name: "Claude website generation",
      assert: () => expect(hasWorkflow("19-claude-generation.json")).toBe(true),
    },
    {
      id: 11,
      name: "Native Elementor editing",
      assert: () =>
        expect(
          existsSync(
            path.resolve(
              process.cwd(),
              "wordpress-plugin/aiwp-wp-integration",
            ),
          ),
        ).toBe(true),
    },
    {
      id: 12,
      name: "Manual and AI synchronisation",
      assert: () =>
        expect(hasWorkflow("32-website-sync-orchestrator.json")).toBe(true),
    },
    {
      id: 13,
      name: "Conflict detection",
      assert: () =>
        expect(hasWorkflow("31-website-conflict-detection.json")).toBe(true),
    },
    {
      id: 14,
      name: "Website version history",
      assert: () => expect(hasWorkflow("26-website-snapshot.json")).toBe(true),
    },
    {
      id: 15,
      name: "Previous version restoration",
      assert: () =>
        expect(hasWorkflow("27-version-restoration.json")).toBe(true),
    },
    {
      id: 16,
      name: "Client asset upload",
      assert: () =>
        expect(hasWorkflow("33-client-asset-submission.json")).toBe(true),
    },
    {
      id: 17,
      name: "Client feedback",
      assert: () => expect(hasWorkflow("34-client-feedback.json")).toBe(true),
    },
    {
      id: 18,
      name: "Client approval",
      assert: () => expect(hasWorkflow("36-client-approval.json")).toBe(true),
    },
    {
      id: 19,
      name: "Automated QA",
      assert: () => expect(hasWorkflow("38-website-qa.json")).toBe(true),
    },
    {
      id: 20,
      name: "Authorised publishing",
      assert: () => {
        expect(hasWorkflow("41-website-publishing.json")).toBe(true);
        expect(LIFECYCLE_STATUSES).toContain("ready_to_publish");
      },
    },
    {
      id: 21,
      name: "Backup creation",
      assert: () => {
        expect(hasWorkflow("43-scheduled-website-backup.json")).toBe(true);
        expect(BACKUP_TYPES).toContain("website_json");
      },
    },
    {
      id: 22,
      name: "Backup recovery",
      assert: () => expect(hasWorkflow("46-backup-recovery.json")).toBe(true),
    },
    {
      id: 23,
      name: "Cross-client access prevention",
      assert: () => {
        expect(isAgencyInternalPath("/backups")).toBe(true);
        expect(
          existsSync(
            path.resolve(process.cwd(), "supabase/tests/client_isolation.sql"),
          ),
        ).toBe(true);
      },
    },
    {
      id: 24,
      name: "Workflow retry safety",
      assert: () => {
        expect(hasWorkflow("47-workflow-failure-notification.json")).toBe(true);
        expect(
          existsSync(
            path.resolve(
              process.cwd(),
              "src/services/monitoring/monitoringService.ts",
            ),
          ),
        ).toBe(true);
      },
    },
  ];

  for (const s of scenarios) {
    it(`${s.id}. ${s.name}`, () => {
      s.assert();
    });
  }
});
