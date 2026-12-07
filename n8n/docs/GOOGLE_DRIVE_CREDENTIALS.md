# Google Drive credentials & permissions (Phase 7)

All Google Drive API calls run **only in n8n**. Next.js never holds Google client secrets or access tokens.

**Target n8n:** 1.72.x  
**Runtime Drive validation:** OAuth bound; Client A Ensure live-verified (`ready`, 9 folders) on 2026-11-30. Client B / two-client isolation still pending.

## Credential options

| Mode | When to use | n8n binding |
|------|-------------|-------------|
| **OAuth 2.0 (preferred)** | Agency Google Workspace user/admin with Shared Drive access | n8n Google OAuth2 credential / HTTP Request OAuth2 |
| **Service account + Shared Drive** | Org permits SA; SA must be member of the Shared Drive | n8n service account JSON in credential manager (never in workflow JSON) |

Set env flag after binding (do not commit secrets):

- `AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND=true`
- `AIWP_GOOGLE_SHARED_DRIVE_ID=<shared-drive-id>` (required for SA/Shared Drive layouts)
- `AIWP_CALLBACK_BASE_URL` + HMAC signature binding (same as Phase 5)

## Required Google scopes / capabilities

Minimum:

- `https://www.googleapis.com/auth/drive` **or** constrained:
  - `drive.file` is insufficient for reconciliation search across client folders created by the app — prefer full Drive scope on the **agency** account limited to the Shared Drive.
- Create/list/update files and folders in the agency Shared Drive
- Read/write **appProperties** (`aiwp_client_id`, `aiwp_folder_key`, `aiwp_project_id`, `aiwp_client_file_id`)
- Media upload (resumable recommended) and media download

**Forbidden:** making client folders or files publicly accessible (`anyoneWithLink` / public ACLs).

## Identity rules

1. Exactly **one** permanent parent folder per client UUID.
2. Store Drive **folder IDs** in Supabase (`client_drive_folders` + `clients.google_drive_folder_id`).
3. Correlation ID: permanent client UUID in `appProperties.aiwp_client_id`.
4. **Never** treat folder display names as identity.
5. Idempotency key for provision: `drive-provision:{clientId}`.
6. Concurrent ensures use `drive_provision_locks`.
7. If Drive create succeeds but DB persist fails → callback `partial_failure` + reconciliation workflow `07`.

## Standard subfolders (`folder_key`)

`client_profile`, `meeting_transcripts`, `requirements`, `brand_assets`, `website_projects`, `website_versions`, `feedback`, `approvals`, `backups`

Project-specific files live under `website_projects` / `website_versions` with `aiwp_project_id` appProperty when applicable.

## Workflows

| File | Path | Event |
|------|------|-------|
| `04-google-drive-provisioning.json` | `/webhook/aiwp/google-drive-provisioning` | `drive.provision` |
| `05-google-drive-file-upload.json` | `/webhook/aiwp/google-drive-file-upload` | stream upload |
| `06-google-drive-file-management.json` | `/webhook/aiwp/google-drive-file-management` | list/metadata/download |
| `07-google-drive-reconciliation.json` | `/webhook/aiwp/google-drive-reconciliation` | `drive.reconcile` |

Exported **inactive**. Wire Drive HTTP/API nodes with bound credentials before activation — do not invent or commit credential parameters in JSON.

## Two-client verification checklist

1. Create Client A and Client B (distinct UUIDs).
2. Run Ensure folders for each.
3. Confirm two different `parent_folder_id` values in Supabase.
4. Confirm each folder’s `appProperties.aiwp_client_id` matches its UUID.
5. Upload a file to each; list/download only succeeds for the owning client session/grants.
6. Simulate concurrent ensure on Client A — second request must hit lock/idempotency, not a second parent.
