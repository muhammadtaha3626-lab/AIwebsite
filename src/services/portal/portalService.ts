import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { resolvePortalUpload } from "@/lib/portal/uploadPolicy";
import type { PortalSession } from "@/lib/api/portalGuard";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { streamUploadToN8n } from "@/services/drive/driveFileService";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

function assertOwnClient(session: PortalSession, clientId: string) {
  if (session.clientId !== clientId) {
    throw new AppError("FORBIDDEN", "Cross-client access denied.");
  }
}

async function createNotification(input: {
  clientId: string;
  userId?: string | null;
  kind: string;
  title: string;
  body: string;
  linkPath?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const supabase = await requireUserSupabase();
  await supabase.from("portal_notifications").insert({
    client_id: input.clientId,
    user_id: input.userId ?? null,
    kind: input.kind,
    title: input.title,
    body: input.body,
    link_path: input.linkPath ?? null,
    metadata: input.metadata ?? {},
  });
}

export async function getPortalOverview(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const clientId = session.clientId;

  const [
    clientRes,
    projectsRes,
    websitesRes,
    notificationsRes,
    revisionsCountRes,
    approvalsCountRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("id, display_name, email, status, client_can_publish")
      .eq("id", clientId)
      .maybeSingle(),
    supabase
      .from("projects")
      .select("id, name, status, created_at, updated_at")
      .eq("client_id", clientId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("websites")
      .select(
        "id, name, status, project_id, staging_url, current_version_id, active_version_id, updated_at",
      )
      .eq("client_id", clientId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("portal_notifications")
      .select("*")
      .eq("client_id", clientId)
      .or(`user_id.is.null,user_id.eq.${session.id}`)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("revision_requests")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("status", "open"),
    supabase
      .from("approvals")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("scope", "client_version")
      .eq("status", "approved"),
  ]);

  if (!clientRes.data) {
    throw new AppError("NOT_FOUND", "Client organisation not found.");
  }

  const client = clientRes.data as {
    id: string;
    display_name: string | null;
    email: string;
    status: string;
    client_can_publish?: boolean;
  };

  return {
    client: {
      id: client.id,
      displayName: client.display_name,
      email: client.email,
      status: client.status,
      canPublish: Boolean(client.client_can_publish),
    },
    projects: projectsRes.data ?? [],
    websites: websitesRes.data ?? [],
    notifications: notificationsRes.data ?? [],
    counts: {
      openRevisions: revisionsCountRes.count ?? 0,
      clientApprovals: approvalsCountRes.count ?? 0,
    },
    notice:
      "Agency retains final publishing authority unless explicitly authorised.",
  };
}

export async function listPortalProjects(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, status, created_at, updated_at")
    .eq("client_id", session.clientId)
    .order("updated_at", { ascending: false });
  if (error) {
    throw new AppError("INTERNAL", "Failed to list projects.", { cause: error });
  }
  return data ?? [];
}

export async function getProjectProgress(
  session: PortalSession,
  projectId: string,
) {
  const supabase = await requireUserSupabase();
  const { data: project, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .eq("client_id", session.clientId)
    .maybeSingle();
  if (error || !project) {
    throw new AppError("NOT_FOUND", "Project not found.", { cause: error });
  }

  const [{ data: websites }, { data: versions }, { data: approvals }] =
    await Promise.all([
      supabase
        .from("websites")
        .select("id, name, status, staging_url, current_version_id")
        .eq("project_id", projectId)
        .eq("client_id", session.clientId),
      supabase
        .from("website_versions")
        .select("id, version_number, origin, content_hash, created_at, website_id")
        .eq("project_id", projectId)
        .eq("client_id", session.clientId)
        .order("version_number", { ascending: false })
        .limit(20),
      supabase
        .from("approvals")
        .select("id, website_version_id, content_hash, status, scope, created_at")
        .eq("client_id", session.clientId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  return {
    project,
    websites: websites ?? [],
    recentVersions: versions ?? [],
    approvals: approvals ?? [],
  };
}

export async function uploadPortalAsset(input: {
  session: PortalSession;
  kind: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  projectId?: string | null;
  body: ReadableStream<Uint8Array> | null;
  contentType: string | null;
  contentLength: string | null;
}) {
  let policy;
  try {
    policy = resolvePortalUpload({
      kind: input.kind,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      fileName: input.fileName,
    });
  } catch (e) {
    throw new AppError(
      "BAD_REQUEST",
      e instanceof Error ? e.message : "Invalid upload.",
    );
  }

  if (input.projectId) {
    const supabase = await requireUserSupabase();
    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", input.projectId)
      .eq("client_id", input.session.clientId)
      .maybeSingle();
    if (!project) {
      throw new AppError("FORBIDDEN", "Project does not belong to this client.");
    }
  }

  const result = await streamUploadToN8n({
    clientId: input.session.clientId,
    actor: input.session,
    fileName: input.fileName,
    mimeType: input.mimeType ?? undefined,
    sizeBytes: input.sizeBytes ?? undefined,
    folderKey: policy.folderKey,
    projectId: input.projectId ?? null,
    purpose: policy.purpose,
    body: input.body,
    contentType: input.contentType,
    contentLength: input.contentLength,
  });

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "portal.asset_submission",
      clientId: input.session.clientId,
      projectId: input.projectId ?? undefined,
      workflowPath: N8N_WEBHOOK_PATHS.clientAssetSubmission,
      idempotencyKey: `portal-asset:${(result.file as { id: string }).id}`,
      payload: {
        client_id: input.session.clientId,
        client_file_id: (result.file as { id: string }).id,
        kind: policy.kind,
        file_name: input.fileName,
        purpose: policy.purpose,
        folder_key: policy.folderKey,
      },
    }).catch(() => undefined);
  }

  await createNotification({
    clientId: input.session.clientId,
    userId: input.session.id,
    kind: "asset_received",
    title: "Asset submitted",
    body: `${input.fileName} was received for your brand library.`,
    linkPath: "/portal/assets",
    metadata: { clientFileId: (result.file as { id: string }).id },
  });

  return {
    ...result,
    kind: policy.kind,
    // Never return Drive credentials or unrestricted folder links
    drive: { status: result.status },
  };
}

export async function listPortalAssets(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("client_files")
    .select(
      "id, purpose, file_name, mime_type, size_bytes, upload_status, scan_status, project_id, created_at",
    )
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list assets.", { cause: error });
  }
  // Strip drive links from client response
  return (data ?? []).map((row) => ({
    ...row,
    drive_web_view_link: undefined,
    drive_file_id: undefined,
    storage_path: undefined,
  }));
}

export async function createPortalSubmission(input: {
  session: PortalSession;
  kind: "testimonial" | "website_content" | "reference_website" | "brand_note";
  title?: string | null;
  body: string;
  projectId?: string | null;
  websiteId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const supabase = await requireUserSupabase();
  if (input.projectId) {
    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", input.projectId)
      .eq("client_id", input.session.clientId)
      .maybeSingle();
    if (!project) {
      throw new AppError("FORBIDDEN", "Project does not belong to this client.");
    }
  }

  const { data, error } = await supabase
    .from("portal_submissions")
    .insert({
      client_id: input.session.clientId,
      project_id: input.projectId ?? null,
      website_id: input.websiteId ?? null,
      submitted_by: input.session.id,
      kind: input.kind,
      title: input.title ?? null,
      body: input.body,
      metadata: input.metadata ?? {},
      status: "submitted",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create submission.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    const eventType =
      input.kind === "testimonial" || input.kind === "website_content"
        ? "portal.asset_submission"
        : "portal.asset_submission";
    await triggerWorkflowAsync({
      eventType,
      clientId: input.session.clientId,
      projectId: input.projectId ?? undefined,
      workflowPath: N8N_WEBHOOK_PATHS.clientAssetSubmission,
      idempotencyKey: `portal-submission:${(data as { id: string }).id}`,
      payload: {
        client_id: input.session.clientId,
        submission_id: (data as { id: string }).id,
        kind: input.kind,
      },
    }).catch(() => undefined);
  }

  return data;
}

export async function listPortalSubmissions(
  session: PortalSession,
  kind?: string,
) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("portal_submissions")
    .select("*")
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (kind) query = query.eq("kind", kind);
  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list submissions.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function listPortalPreviews(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data: websites } = await supabase
    .from("websites")
    .select(
      "id, name, status, staging_url, project_id, current_version_id, active_version_id",
    )
    .eq("client_id", session.clientId);

  const { data: grants } = await supabase
    .from("staging_preview_grants")
    .select(
      "id, website_id, website_version_id, expires_at, revoked_at, created_at",
    )
    .eq("client_id", session.clientId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  // Never expose unrestricted staging URLs without a grant
  const grantedSiteIds = new Set(
    (grants ?? []).map((g) => (g as { website_id: string }).website_id),
  );

  return {
    websites: (websites ?? []).map((w) => {
      const row = w as {
        id: string;
        name: string;
        status: string;
        staging_url: string | null;
        project_id: string;
        current_version_id: string | null;
      };
      const hasGrant = grantedSiteIds.has(row.id);
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        projectId: row.project_id,
        currentVersionId: row.current_version_id,
        previewAvailable: hasGrant && Boolean(row.staging_url),
        // Opaque — actual URL only via grant redeem endpoint
        stagingUrlVisible: false,
      };
    }),
    grants: (grants ?? []).map((g) => ({
      id: (g as { id: string }).id,
      websiteId: (g as { website_id: string }).website_id,
      versionId: (g as { website_version_id: string | null }).website_version_id,
      expiresAt: (g as { expires_at: string }).expires_at,
    })),
    notice:
      "Confidential staging previews require a secure grant. Public access is blocked.",
  };
}

export async function issueStagingPreviewGrant(input: {
  session: PortalSession;
  websiteId: string;
  websiteVersionId?: string | null;
  ttlHours?: number;
}) {
  const supabase = await requireUserSupabase();
  const { data: website } = await supabase
    .from("websites")
    .select("id, client_id, project_id, staging_url, current_version_id")
    .eq("id", input.websiteId)
    .eq("client_id", input.session.clientId)
    .maybeSingle();
  if (!website) {
    throw new AppError("NOT_FOUND", "Website not found for this client.");
  }
  const site = website as {
    id: string;
    client_id: string;
    project_id: string;
    staging_url: string | null;
    current_version_id: string | null;
  };
  if (!site.staging_url) {
    throw new AppError(
      "NOT_CONFIGURED",
      "Staging preview URL is not_configured for this website.",
    );
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(
    Date.now() + (input.ttlHours ?? 24) * 3600 * 1000,
  ).toISOString();

  const versionId =
    input.websiteVersionId ?? site.current_version_id ?? null;

  const { data, error } = await supabase
    .from("staging_preview_grants")
    .insert({
      client_id: site.client_id,
      project_id: site.project_id,
      website_id: site.id,
      website_version_id: versionId,
      token_hash: tokenHash,
      preview_url: site.staging_url,
      expires_at: expiresAt,
      created_by: input.session.id,
    })
    .select("id, expires_at")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to issue preview grant.", {
      cause: error,
    });
  }

  await createNotification({
    clientId: site.client_id,
    userId: input.session.id,
    kind: "preview_ready",
    title: "Secure preview ready",
    body: "A time-limited staging preview grant was issued.",
    linkPath: "/portal/previews",
  });

  return {
    grantId: (data as { id: string }).id,
    expiresAt: (data as { expires_at: string }).expires_at,
    // One-time reveal of token to the authenticated client only
    accessToken: rawToken,
    previewPath: `/api/v1/portal/previews/access?token=${rawToken}`,
  };
}

export async function redeemStagingPreviewToken(rawToken: string) {
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("staging_preview_grants")
    .select("*")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (error || !data) {
    throw new AppError("FORBIDDEN", "Invalid or expired preview grant.");
  }

  const grant = data as {
    preview_url: string | null;
    client_id: string;
    website_id: string;
  };
  if (!grant.preview_url) {
    throw new AppError("NOT_FOUND", "Preview URL missing.");
  }

  return {
    previewUrl: grant.preview_url,
    clientId: grant.client_id,
    websiteId: grant.website_id,
  };
}

export async function listApprovedVersions(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data: approvals, error } = await supabase
    .from("approvals")
    .select(
      "id, website_version_id, content_hash, status, scope, comment, created_at",
    )
    .eq("client_id", session.clientId)
    .eq("status", "approved")
    .in("scope", ["client_version", "client_content"])
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new AppError("INTERNAL", "Failed to list approved versions.", {
      cause: error,
    });
  }

  const versionIds = (approvals ?? []).map(
    (a) => (a as { website_version_id: string }).website_version_id,
  );
  let versions: unknown[] = [];
  if (versionIds.length) {
    const { data } = await supabase
      .from("website_versions")
      .select(
        "id, version_number, website_id, project_id, content_hash, origin, created_at, preview_screenshot_refs",
      )
      .eq("client_id", session.clientId)
      .in("id", versionIds);
    versions = data ?? [];
  }

  return { approvals: approvals ?? [], versions };
}

export async function submitFeedback(input: {
  session: PortalSession;
  websiteVersionId: string;
  body: string;
  rating?: number | null;
  subject?: string | null;
}) {
  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("id, client_id, project_id")
    .eq("id", input.websiteVersionId)
    .eq("client_id", input.session.clientId)
    .maybeSingle();
  if (!version) {
    throw new AppError(
      "FORBIDDEN",
      "Website version not found for this client.",
    );
  }

  const { data, error } = await supabase
    .from("feedback")
    .insert({
      client_id: input.session.clientId,
      website_version_id: input.websiteVersionId,
      project_id: (version as { project_id: string }).project_id,
      author_user_id: input.session.id,
      body: input.body,
      rating: input.rating ?? null,
      subject: input.subject ?? null,
      status: "open",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to submit feedback.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "portal.feedback",
      clientId: input.session.clientId,
      projectId: (version as { project_id: string }).project_id,
      workflowPath: N8N_WEBHOOK_PATHS.clientFeedback,
      idempotencyKey: `portal-feedback:${(data as { id: string }).id}`,
      payload: {
        feedback_id: (data as { id: string }).id,
        website_version_id: input.websiteVersionId,
        client_id: input.session.clientId,
      },
    }).catch(() => undefined);
  }

  return data;
}

export async function listFeedback(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("feedback")
    .select("*")
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list feedback.", { cause: error });
  }
  return data ?? [];
}

export async function submitRevisionRequest(input: {
  session: PortalSession;
  websiteVersionId: string;
  summary: string;
  details?: Record<string, unknown>;
}) {
  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("id, client_id, project_id")
    .eq("id", input.websiteVersionId)
    .eq("client_id", input.session.clientId)
    .maybeSingle();
  if (!version) {
    throw new AppError(
      "FORBIDDEN",
      "Website version not found for this client.",
    );
  }

  const { data, error } = await supabase
    .from("revision_requests")
    .insert({
      client_id: input.session.clientId,
      website_version_id: input.websiteVersionId,
      project_id: (version as { project_id: string }).project_id,
      requested_by: input.session.id,
      summary: input.summary,
      details: input.details ?? {},
      status: "open",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create revision request.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "portal.revision_request",
      clientId: input.session.clientId,
      projectId: (version as { project_id: string }).project_id,
      workflowPath: N8N_WEBHOOK_PATHS.clientRevisionRequest,
      idempotencyKey: `portal-revision:${(data as { id: string }).id}`,
      payload: {
        revision_request_id: (data as { id: string }).id,
        website_version_id: input.websiteVersionId,
        client_id: input.session.clientId,
        summary: input.summary,
      },
    }).catch(() => undefined);
  }

  await createNotification({
    clientId: input.session.clientId,
    userId: input.session.id,
    kind: "revision_update",
    title: "Revision requested",
    body: input.summary,
    linkPath: "/portal/revisions",
  });

  return data;
}

export async function listRevisionRequests(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("revision_requests")
    .select("*")
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list revision requests.", {
      cause: error,
    });
  }
  return data ?? [];
}

/**
 * Client approve/reject of a website version.
 * Binds exact version ID + content hash. Never grants final publish unless agency policy allows.
 */
export async function submitClientApproval(input: {
  session: PortalSession;
  websiteVersionId: string;
  contentHash: string;
  decision: "approved" | "rejected";
  comment?: string | null;
}) {
  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("id, client_id, project_id, content_hash, website_id")
    .eq("id", input.websiteVersionId)
    .eq("client_id", input.session.clientId)
    .maybeSingle();

  if (!version) {
    throw new AppError(
      "FORBIDDEN",
      "Website version not found for this client.",
    );
  }

  const ver = version as {
    id: string;
    client_id: string;
    project_id: string;
    content_hash: string;
    website_id: string;
  };

  if (ver.content_hash !== input.contentHash) {
    throw new AppError(
      "CONFLICT",
      "Content hash does not match the stored website version. Approval rejected.",
      {
        details: {
          expected: ver.content_hash,
          provided: input.contentHash,
        },
      },
    );
  }

  const { data: client } = await supabase
    .from("clients")
    .select("client_can_publish")
    .eq("id", input.session.clientId)
    .maybeSingle();

  const canPublish = Boolean(
    (client as { client_can_publish?: boolean } | null)?.client_can_publish,
  );

  const { data, error } = await supabase
    .from("approvals")
    .insert({
      client_id: input.session.clientId,
      website_version_id: ver.id,
      content_hash: input.contentHash,
      approver_user_id: input.session.id,
      scope: "client_version",
      status: input.decision === "approved" ? "approved" : "rejected",
      decision: input.decision,
      comment: input.comment ?? null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to record approval decision.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "portal.approval",
      clientId: input.session.clientId,
      projectId: ver.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.clientApproval,
      idempotencyKey: `portal-approval:${(data as { id: string }).id}`,
      payload: {
        approval_id: (data as { id: string }).id,
        website_version_id: ver.id,
        content_hash: input.contentHash,
        decision: input.decision,
        client_can_publish: canPublish,
        final_publish_authorised: false,
        note: canPublish
          ? "Client publish flag is set; agency publish workflow still required."
          : "Agency retains final publishing authority.",
      },
    }).catch(() => undefined);

    await triggerWorkflowAsync({
      eventType: "portal.notification",
      clientId: input.session.clientId,
      projectId: ver.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.clientNotification,
      idempotencyKey: `portal-notify-approval:${(data as { id: string }).id}`,
      payload: {
        kind: "approval_decision",
        title: `Version ${input.decision}`,
        body: input.comment ?? `Client ${input.decision} version ${ver.id}`,
        client_id: input.session.clientId,
        user_id: input.session.id,
      },
    }).catch(() => undefined);
  }

  await createNotification({
    clientId: input.session.clientId,
    userId: input.session.id,
    kind: "approval_decision",
    title: `Version ${input.decision}`,
    body:
      input.comment ??
      `Your ${input.decision} decision was recorded for the exact version + content hash.`,
    linkPath: "/portal/approvals",
  });

  return {
    approval: data,
    finalPublishAuthorised: false,
    clientCanPublishFlag: canPublish,
    notice:
      "Client approval is recorded. Agency retains final publishing authority unless explicitly authorised by policy — and even then agency publish workflow is required.",
  };
}

export async function listPortalApprovals(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("approvals")
    .select("*")
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list approvals.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function listPortalNotifications(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("portal_notifications")
    .select("*")
    .eq("client_id", session.clientId)
    .or(`user_id.is.null,user_id.eq.${session.id}`)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list notifications.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function markNotificationRead(
  session: PortalSession,
  notificationId: string,
) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("portal_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("client_id", session.clientId)
    .select("*")
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Notification not found.", { cause: error });
  }
  return data;
}

export async function listVersionsForApproval(session: PortalSession) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("website_versions")
    .select(
      "id, version_number, website_id, project_id, content_hash, origin, provider, created_at, preview_screenshot_refs",
    )
    .eq("client_id", session.clientId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list versions.", { cause: error });
  }
  return data ?? [];
}

/** Used by isolation tests / agency verification helpers */
export { assertOwnClient };
