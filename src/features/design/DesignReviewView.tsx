"use client";

import * as React from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  CircularProgress,
  LinearProgress,
  Skeleton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import FullscreenOutlinedIcon from "@mui/icons-material/FullscreenOutlined";
import CloseFullscreenOutlinedIcon from "@mui/icons-material/CloseFullscreenOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import HighlightOffOutlinedIcon from "@mui/icons-material/HighlightOffOutlined";
import ComputerOutlinedIcon from "@mui/icons-material/ComputerOutlined";
import PhoneIphoneOutlinedIcon from "@mui/icons-material/PhoneIphoneOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusChip,
} from "@/components/ui";
import {
  DESIGN_PROVIDER_LABEL,
  designAgentHeadline,
  normalizeDesignProvider,
  type DesignProvider,
} from "@/lib/design/providerRotation";
import {
  downloadDesignPdf,
  downloadDesignPng,
  downloadTextFile,
  pickPreviewImageUrl,
  preparePrototypeHtmlForPreview,
  safeDisplayText,
} from "./designShareDownloads";
import { FigmaExportButton } from "./FigmaExportButton";

type DesignConcept = {
  id: string;
  title: string | null;
  summary: string | null;
  status: string;
  version_number: number;
  content_hash: string | null;
  desktop_preview_data_url: string | null;
  mobile_preview_data_url: string | null;
  prototype_html?: string | null;
  render_mode: string;
  live_ai: boolean;
  created_at: string;
  decision_feedback: string | null;
  source: string;
  meeting_id?: string | null;
  client_email?: string | null;
  design_version_label?: string | null;
  drive_transcript_file_id?: string | null;
  drive_transcript_file_name?: string | null;
  approval_status?: string | null;
  provider?: string | null;
  model?: string | null;
  /** cursor = Grok Designs; api = Anthropic-key Claude Design tab */
  ai_backend?: string | null;
  design_provider?: string | null;
  design_provider_label?: string | null;
  /** Slim phase1 metadata from list hydrate (transcript batching). */
  design_spec?: {
    phase1?: Record<string, unknown>;
  } | null;
  /** False until the heavy preview payload is fetched for this concept. */
  preview_loaded?: boolean;
  wordpress_package?: {
    html?: string | null;
    css?: string | null;
    javascript?: string | null;
    custom_html?: string | null;
    readme?: string | null;
    files?: Array<{ name: string; mime?: string; content: string }>;
  } | null;
  production_html?: string | null;
  production_css?: string | null;
  production_javascript?: string | null;
  wordpress_custom_html?: string | null;
  wordpress_upload?: {
    ok?: boolean;
    status?: string;
    message?: string;
    link?: string | null;
    editLink?: string | null;
    pageId?: number | null;
  } | null;
  wordpress_page_url?: string | null;
  wordpress_edit_url?: string | null;
};

type Props = {
  /** Agency list can include all clients; portal is scoped server-side. */
  mode: "agency" | "portal";
};

type DesignReviewTab = "claude" | "grok";

/** Display order requested for the three parallel compare boxes. */
const AGENT_COLUMNS: DesignProvider[] = ["openai", "anthropic", "gemini"];

function isReviewable(status: string) {
  return status === "ready" || status === "awaiting_approval";
}

function isRevisable(status: string) {
  return (
    status === "ready" ||
    status === "awaiting_approval" ||
    status === "approved"
  );
}

function isGeneratingStatus(status: string) {
  return (
    status === "queued" ||
    status === "generating" ||
    status === "rendering"
  );
}

function activeConceptRank(status: string) {
  if (isReviewable(status)) return 3;
  if (isGeneratingStatus(status)) return 2;
  if (status === "approved") return 1;
  return 0;
}

type DesignChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  body: string;
  created_at: string;
  revision_concept_id?: string | null;
};

function versionLabel(item: DesignConcept) {
  return item.design_version_label || `v${item.version_number}`;
}

function shareFilename(item: DesignConcept, ext: "png" | "pdf") {
  const base = `${versionLabel(item)}_${safeDisplayText(item.title, "design")}`
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 80);
  return `${base || "design-preview"}.${ext}`;
}

function conceptProvider(item: DesignConcept): DesignProvider | null {
  return (
    normalizeDesignProvider(item.design_provider) ??
    normalizeDesignProvider(item.provider) ??
    normalizeDesignProvider(item.design_provider_label)
  );
}

/** Cursor/Grok-labeled models (Grok Designs tab), e.g. cursor-claude. */
function isCursorGrokDesign(item: DesignConcept): boolean {
  const model = String(item.model || "")
    .trim()
    .toLowerCase();
  const backend = String(
    (item as { ai_backend?: string | null }).ai_backend || "",
  )
    .trim()
    .toLowerCase();
  if (backend === "cursor") return true;
  if (backend === "api") return false;
  return model.startsWith("cursor-") || model === "cursor-agent";
}

/** Real Anthropic API Claude (Claude Design tab). */
function isAnthropicApiDesign(item: DesignConcept): boolean {
  if (conceptProvider(item) !== "anthropic") return false;
  if (isCursorGrokDesign(item)) return false;
  const model = String(item.model || "")
    .trim()
    .toLowerCase();
  const backend = String(
    (item as { ai_backend?: string | null }).ai_backend || "",
  )
    .trim()
    .toLowerCase();
  if (backend === "api") return true;
  return /^claude[-_]/.test(model);
}

function transcriptKey(item: DesignConcept): string {
  const fromPhase1 = (() => {
    const spec = item.design_spec;
    if (!spec || typeof spec !== "object") return null;
    const phase1 = (spec as { phase1?: Record<string, unknown> }).phase1;
    if (!phase1 || typeof phase1 !== "object") return null;
    const id = phase1.drive_transcript_file_id;
    const name = phase1.drive_transcript_file_name;
    if (typeof id === "string" && id.trim()) return id.trim();
    if (typeof name === "string" && name.trim()) return name.trim();
    return null;
  })();
  return (
    item.drive_transcript_file_id ||
    fromPhase1 ||
    item.meeting_id ||
    item.drive_transcript_file_name ||
    `solo:${item.id}`
  );
}

function sortConceptsNewestFirst(a: DesignConcept, b: DesignConcept) {
  const aR = activeConceptRank(a.status);
  const bR = activeConceptRank(b.status);
  if (aR !== bR) return bR - aR;
  if ((b.version_number || 0) !== (a.version_number || 0)) {
    return (b.version_number || 0) - (a.version_number || 0);
  }
  return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
}

/** Latest parallel batch (same transcript/meeting), one concept per Grok agent. */
function pickParallelBatch(items: DesignConcept[]): {
  groupKey: string;
  byProvider: Partial<Record<DesignProvider, DesignConcept>>;
  anthropicApi: DesignConcept | null;
} {
  if (!items.length) {
    return { groupKey: "", byProvider: {}, anthropicApi: null };
  }

  const groups = new Map<string, DesignConcept[]>();
  for (const item of items) {
    const key = transcriptKey(item);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  const ranked = [...groups.entries()].sort((a, b) => {
    const aReview = a[1].some((i) => isReviewable(i.status)) ? 1 : 0;
    const bReview = b[1].some((i) => isReviewable(i.status)) ? 1 : 0;
    if (aReview !== bReview) return bReview - aReview;
    const aTime = Math.max(...a[1].map((i) => Date.parse(i.created_at) || 0));
    const bTime = Math.max(...b[1].map((i) => Date.parse(i.created_at) || 0));
    return bTime - aTime;
  });

  const [groupKey, groupItems] = ranked[0];
  const byProvider: Partial<Record<DesignProvider, DesignConcept>> = {};
  for (const provider of AGENT_COLUMNS) {
    const candidates = groupItems.filter((item) => {
      if (conceptProvider(item) !== provider) return false;
      // Grok Designs: Cursor/Grok models only. Anthropic-key Claude is its own tab.
      if (isAnthropicApiDesign(item)) return false;
      if (provider === "anthropic") {
        const hasCursorClaude = groupItems.some(
          (row) =>
            conceptProvider(row) === "anthropic" && isCursorGrokDesign(row),
        );
        if (hasCursorClaude) return isCursorGrokDesign(item);
      }
      return true;
    });
    if (!candidates.length) continue;
    candidates.sort(sortConceptsNewestFirst);
    byProvider[provider] = candidates[0];
  }

  // Only show Anthropic-key Claude for THIS transcript/meeting batch.
  // Cross-batch fallback made Claude Design look "done" while personal API never ran.
  const apiInGroup = groupItems
    .filter(isAnthropicApiDesign)
    .sort(sortConceptsNewestFirst);
  return {
    groupKey,
    byProvider,
    anthropicApi: apiInGroup[0] ?? null,
  };
}

function conceptNeedsPreview(item: DesignConcept) {
  return item.preview_loaded !== true;
}

function visibleConceptIds(
  items: DesignConcept[],
  reviewTab: DesignReviewTab,
  selectedId: string,
): string[] {
  const batch = pickParallelBatch(items);
  const ids = new Set<string>();
  if (selectedId) ids.add(selectedId);
  if (reviewTab === "claude") {
    if (batch.anthropicApi) ids.add(batch.anthropicApi.id);
  } else {
    for (const provider of AGENT_COLUMNS) {
      const concept = batch.byProvider[provider];
      if (concept) ids.add(concept.id);
    }
  }
  return Array.from(ids);
}

function conceptPreviewState(item: DesignConcept, viewport: "desktop" | "mobile") {
  const previewPending = conceptNeedsPreview(item);
  const previewUrl =
    viewport === "mobile"
      ? item.mobile_preview_data_url
      : item.desktop_preview_data_url;
  const rawHtmlPreview =
    item.prototype_html?.trim() ||
    item.wordpress_custom_html?.trim() ||
    item.wordpress_package?.custom_html?.trim() ||
    "";
  const htmlPreview = rawHtmlPreview
    ? preparePrototypeHtmlForPreview(rawHtmlPreview)
    : "";
  const useHtmlPreview = Boolean(htmlPreview);
  const shareImageUrl = pickPreviewImageUrl({
    current: previewUrl,
    desktop: item.desktop_preview_data_url,
    mobile: item.mobile_preview_data_url,
  });
  return {
    previewUrl,
    htmlPreview,
    useHtmlPreview,
    previewPending,
    canExpand: useHtmlPreview || Boolean(previewUrl),
    canDownloadPng: Boolean(shareImageUrl || htmlPreview),
    canDownloadPdf: Boolean(shareImageUrl || htmlPreview),
    shareExportInput: {
      currentPreviewUrl: previewUrl,
      desktopPreviewUrl: item.desktop_preview_data_url,
      mobilePreviewUrl: item.mobile_preview_data_url,
      html: htmlPreview,
      viewportWidth: viewport === "mobile" ? 390 : 1280,
      preferHtml: useHtmlPreview,
    },
  };
}

function PreviewFrame(props: {
  item: DesignConcept;
  viewport: "desktop" | "mobile";
  fullscreen?: boolean;
}) {
  const { item, viewport, fullscreen = false } = props;
  const { previewUrl, htmlPreview, useHtmlPreview, previewPending } =
    conceptPreviewState(item, viewport);
  const generating = isGeneratingStatus(item.status);
  const showPreviewLoader = generating || previewPending;
  const loaderLabel = previewPending
    ? "Loading preview…"
    : "Generating preview…";
  const frameHeight = fullscreen
    ? "100%"
    : viewport === "mobile"
      ? { xs: 360, md: 420 }
      : { xs: 320, md: 400 };
  const skeletonHeight = fullscreen
    ? "70%"
    : viewport === "mobile"
      ? 360
      : 320;

  return (
    <Box
      sx={{
        position: "relative",
        borderRadius: fullscreen ? 0 : 2,
        overflow: "hidden",
        bgcolor: "background.default",
        border: fullscreen ? 0 : 1,
        borderColor: "divider",
        minHeight: fullscreen ? "100%" : frameHeight,
        height: fullscreen ? "100%" : undefined,
        display: "flex",
        justifyContent: "center",
        alignItems: useHtmlPreview ? "stretch" : "flex-start",
        p: useHtmlPreview ? 0 : { xs: 1, sm: 1.5 },
      }}
    >
      {useHtmlPreview ? (
        <Box
          sx={{
            width: viewport === "mobile" ? { xs: "100%", sm: 320 } : "100%",
            maxWidth: "100%",
            height: fullscreen
              ? "100%"
              : viewport === "mobile"
                ? { xs: 400, md: 460 }
                : { xs: 340, md: 400 },
            mx: "auto",
            bgcolor: "#ffffff",
            border: 1,
            borderColor: "divider",
            boxShadow: fullscreen
              ? "none"
              : (theme) =>
                  viewport === "mobile" ? theme.shadows[4] : theme.shadows[1],
          }}
        >
          <iframe
            key={`${item.id}-${item.status}-${item.content_hash || ""}-${htmlPreview.length}`}
            title={`${DESIGN_PROVIDER_LABEL[conceptProvider(item) || "anthropic"]} ${viewport} HTML prototype`}
            srcDoc={htmlPreview}
            sandbox="allow-scripts"
            style={{
              width: "100%",
              height: "100%",
              border: 0,
              display: "block",
              background: "#ffffff",
            }}
          />
        </Box>
      ) : previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${item.id}-${previewUrl}`}
          src={previewUrl}
          alt={`${viewport} design preview`}
          style={{
            maxWidth: "100%",
            maxHeight: fullscreen ? "100%" : undefined,
            height: "auto",
            display: "block",
            objectFit: "contain",
          }}
        />
      ) : showPreviewLoader ? (
        <Stack
          spacing={1.5}
          sx={{ width: "100%", p: { xs: 2, sm: 2.5 } }}
          alignItems="stretch"
        >
          <LinearProgress />
          <Skeleton
            variant="rounded"
            animation="wave"
            height={skeletonHeight}
            sx={{ bgcolor: "action.hover" }}
          />
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
            <CircularProgress size={16} />
            <Typography variant="body2" color="text.secondary">
              {loaderLabel}
            </Typography>
          </Stack>
        </Stack>
      ) : (
        <Typography sx={{ p: 4 }} color="text.secondary" align="center">
          Preview not ready yet ({item.status}).
        </Typography>
      )}

      {generating && (useHtmlPreview || previewUrl) ? (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 1.5,
            bgcolor: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(2px)",
            px: 2,
          }}
        >
          <CircularProgress size={28} sx={{ color: "common.white" }} />
          <Box sx={{ width: "min(280px, 80%)" }}>
            <LinearProgress color="inherit" sx={{ color: "common.white" }} />
          </Box>
          <Typography variant="body2" sx={{ color: "common.white" }} align="center">
            Updating design… preview refreshes automatically
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

function DesignAgentBox(props: {
  provider: DesignProvider;
  item: DesignConcept | null;
  /** True when another agent in this batch is still generating — empty slot may fill soon. */
  expectingGeneration?: boolean;
  busy: boolean;
  shareBusy: "png" | "pdf" | null;
  onApprove: (item: DesignConcept) => void;
  onReject: (item: DesignConcept) => void;
  onDownloadPng: (item: DesignConcept, viewport: "desktop" | "mobile") => void;
  onDownloadPdf: (item: DesignConcept, viewport: "desktop" | "mobile") => void;
  onRefresh: (options?: { quiet?: boolean }) => Promise<void>;
  onConceptUpdated?: (concept: DesignConcept) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const {
    provider,
    item,
    expectingGeneration = false,
    busy,
    shareBusy,
    onApprove,
    onReject,
    onDownloadPng,
    onDownloadPdf,
    onRefresh,
    onConceptUpdated,
    onNotice,
    onError,
  } = props;
  const [viewport, setViewport] = React.useState<"desktop" | "mobile">(
    "desktop",
  );
  const [fullscreenOpen, setFullscreenOpen] = React.useState(false);
  const [chatInput, setChatInput] = React.useState("");
  const [chatMessages, setChatMessages] = React.useState<DesignChatMessage[]>(
    [],
  );
  const [chatLoading, setChatLoading] = React.useState(false);
  const [chatSending, setChatSending] = React.useState(false);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const label = DESIGN_PROVIDER_LABEL[provider];

  const loadChat = React.useCallback(async (conceptId: string) => {
    setChatLoading(true);
    try {
      const res = await fetch(`/api/v1/design-concepts/${conceptId}/revise`);
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error?.message ?? "Failed to load chat");
      }
      setChatMessages((body.items ?? []) as DesignChatMessage[]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Failed to load chat");
    } finally {
      setChatLoading(false);
    }
  }, [onError]);

  React.useEffect(() => {
    if (!fullscreenOpen || !item?.id) return;
    void loadChat(item.id);
  }, [fullscreenOpen, item?.id, loadChat]);

  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatSending]);

  // Parent already polls while generating; only refresh chat when fullscreen is open.
  React.useEffect(() => {
    if (!fullscreenOpen || !item || !isGeneratingStatus(item.status)) return;
    const timer = window.setInterval(() => {
      void loadChat(item.id).catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [fullscreenOpen, item, loadChat]);

  const sendChat = async () => {
    if (!item?.content_hash || !chatInput.trim() || chatSending) return;
    if (!isRevisable(item.status)) return;
    const text = chatInput.trim();
    setChatSending(true);
    setChatInput("");
    const optimistic: DesignChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      body: text,
      created_at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimistic]);
    try {
      const res = await fetch(`/api/v1/design-concepts/${item.id}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          contentHash: item.content_hash,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Revision failed");
      if (body.item) {
        onConceptUpdated?.(body.item as DesignConcept);
      }
      if (Array.isArray(body.messages)) {
        setChatMessages(body.messages as DesignChatMessage[]);
      }
      onNotice(
        body.notice ??
          (body.item?.status === "ready"
            ? "Design updated. Review the new preview."
            : "Revision started. The same AI agent is updating this design."),
      );
      await onRefresh({ quiet: true });
      // Fast follow-up polls so surgical / AI updates appear without reload.
      for (const delay of [1200, 3000, 6000, 12000, 20000, 35000]) {
        window.setTimeout(() => {
          void onRefresh({ quiet: true }).catch(() => undefined);
          if (fullscreenOpen && (body.item?.id || item.id)) {
            void loadChat(String(body.item?.id || item.id)).catch(() => undefined);
          }
        }, delay);
      }
    } catch (e) {
      setChatMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setChatInput(text);
      onError(e instanceof Error ? e.message : "Revision failed");
    } finally {
      setChatSending(false);
    }
  };

  if (!item) {
    return (
      <Paper
        variant="outlined"
        sx={{
          p: 2.5,
          minHeight: 320,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
        }}
      >
        <Typography variant="h6">{label}</Typography>
        {expectingGeneration ? (
          <>
            <LinearProgress />
            <Skeleton
              variant="rounded"
              animation="wave"
              height={240}
              sx={{ bgcolor: "action.hover" }}
            />
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              justifyContent="center"
            >
              <CircularProgress size={16} />
              <Typography variant="body2" color="text.secondary" align="center">
                Waiting for {label} design concept…
              </Typography>
            </Stack>
          </>
        ) : (
          <Box
            sx={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              px: 2,
              py: 6,
            }}
          >
            <Typography variant="body2" color="text.secondary" align="center">
              No {label} concept in this run. Approve the ready design, or start
              a new transcript design to generate all three agents.
            </Typography>
          </Box>
        )}
      </Paper>
    );
  }

  const preview = conceptPreviewState(item, viewport);
  const canFigmaExport = Boolean(
    item.prototype_html?.trim() ||
      item.wordpress_custom_html?.trim() ||
      item.wordpress_package?.html?.trim() ||
      item.wordpress_package?.custom_html?.trim() ||
      item.production_html?.trim(),
  );
  const displayTitle = safeDisplayText(
    item.title,
    safeDisplayText(item.design_version_label, "Website design concept"),
  );
  const generatedAt = item.created_at
    ? new Date(item.created_at).toLocaleString()
    : null;
  const agentInfo = designAgentHeadline({
    provider: item.design_provider || item.provider || provider,
    providerLabel: item.design_provider_label || label,
    model: item.model || null,
  });

  return (
    <>
      <Paper variant="outlined" sx={{ overflow: "hidden", height: "100%" }}>
        <Box sx={{ px: 2, pt: 2, pb: 1.5 }}>
          <Stack
            direction="row"
            spacing={1}
            justifyContent="space-between"
            alignItems="flex-start"
            flexWrap="wrap"
            useFlexGap
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h6" component="h2" gutterBottom noWrap>
                {displayTitle}
              </Typography>
              {item.summary ? (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    mb: 1,
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {safeDisplayText(item.summary, "")}
                </Typography>
              ) : null}
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <StatusChip status={item.status} />
                <Chip
                  size="small"
                  label={`Approval: ${item.approval_status || "pending"}`}
                  variant="outlined"
                />
                {isGeneratingStatus(item.status) ? (
                  <Chip size="small" color="info" label="Processing…" />
                ) : null}
              </Stack>
              {isGeneratingStatus(item.status) ? (
                <LinearProgress sx={{ mt: 1.25, borderRadius: 1 }} />
              ) : null}
              <Stack
                direction="row"
                spacing={1.5}
                flexWrap="wrap"
                useFlexGap
                sx={{ mt: 1 }}
              >
                {item.client_email ? (
                  <Typography variant="caption" color="text.secondary">
                    Client · {item.client_email}
                  </Typography>
                ) : null}
                <Typography variant="caption" color="text.secondary">
                  Version · {versionLabel(item)}
                </Typography>
                {generatedAt ? (
                  <Typography variant="caption" color="text.secondary">
                    Generated · {generatedAt}
                  </Typography>
                ) : null}
              </Stack>

              <Box
                sx={{
                  mt: 1.5,
                  p: 1.5,
                  borderRadius: 2,
                  border: 1,
                  borderColor: "primary.main",
                  bgcolor: (theme) =>
                    theme.palette.mode === "dark"
                      ? "rgba(74, 134, 247, 0.14)"
                      : "rgba(37, 99, 235, 0.08)",
                }}
              >
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <AutoAwesomeOutlinedIcon color="primary" sx={{ mt: 0.25 }} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="overline"
                      color="primary"
                      fontWeight={700}
                      letterSpacing={0.6}
                    >
                      AI agent used
                    </Typography>
                    <Typography variant="subtitle1" fontWeight={700}>
                      {agentInfo.agent}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Model version:{" "}
                      <Box
                        component="span"
                        sx={{
                          fontWeight: 700,
                          color: "text.primary",
                          fontFamily:
                            "ui-monospace, SFMono-Regular, Menlo, monospace",
                        }}
                      >
                        {agentInfo.model}
                      </Box>
                    </Typography>
                  </Box>
                </Stack>
              </Box>
            </Box>

            {isReviewable(item.status) ? (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button
                  size="small"
                  variant="contained"
                  color="success"
                  disabled={busy}
                  startIcon={<CheckCircleOutlineIcon />}
                  onClick={() => onApprove(item)}
                >
                  Approve
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  disabled={busy}
                  startIcon={<HighlightOffOutlinedIcon />}
                  onClick={() => onReject(item)}
                >
                  Reject
                </Button>
              </Stack>
            ) : null}
          </Stack>

          {!item.live_ai ? (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              AI output is stub until the provider is live-verified in n8n.
            </Alert>
          ) : null}
        </Box>

        <Divider />

        <Box
          sx={{
            px: 1.5,
            py: 1,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 1,
            bgcolor: "action.hover",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <ToggleButtonGroup
            exclusive
            size="small"
            value={viewport}
            onChange={(_, v) => {
              if (v) setViewport(v);
            }}
            aria-label={`${label} preview viewport`}
            sx={{
              bgcolor: "background.paper",
              border: 1,
              borderColor: "divider",
              "& .MuiToggleButton-root": {
                color: "text.secondary",
                border: 0,
                px: 1.25,
                "&.Mui-selected": {
                  color: "primary.main",
                  bgcolor: (theme) =>
                    theme.palette.mode === "dark"
                      ? "rgba(74, 134, 247, 0.16)"
                      : "rgba(37, 99, 235, 0.12)",
                },
              },
            }}
          >
            <ToggleButton value="desktop" aria-label="Desktop preview">
              <ComputerOutlinedIcon fontSize="small" sx={{ mr: 0.5 }} />
              Desktop
            </ToggleButton>
            <ToggleButton value="mobile" aria-label="Mobile preview">
              <PhoneIphoneOutlinedIcon fontSize="small" sx={{ mr: 0.5 }} />
              Mobile
            </ToggleButton>
          </ToggleButtonGroup>

          <Box sx={{ flexGrow: 1 }} />

          <Tooltip title="Expand to full screen">
            <span>
              <IconButton
                color="primary"
                disabled={!preview.canExpand}
                onClick={() => setFullscreenOpen(true)}
                aria-label={`Expand ${label} design preview`}
              >
                <FullscreenOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>

          <FigmaExportButton
            conceptId={item.id}
            disabled={!canFigmaExport || isGeneratingStatus(item.status)}
          />

          <Tooltip
            title={
              preview.canDownloadPng
                ? "Download design PNG for client review"
                : "PNG export not available yet"
            }
          >
            <span>
              <Button
                size="small"
                variant="outlined"
                startIcon={<ImageOutlinedIcon />}
                disabled={!preview.canDownloadPng || shareBusy !== null}
                onClick={() => onDownloadPng(item, viewport)}
              >
                {shareBusy === "png" ? "Saving…" : "PNG"}
              </Button>
            </span>
          </Tooltip>

          <Tooltip
            title={
              preview.canDownloadPdf
                ? "Download design PDF for client approval"
                : "PDF export not available yet"
            }
          >
            <span>
              <Button
                size="small"
                variant="contained"
                startIcon={<PictureAsPdfOutlinedIcon />}
                disabled={!preview.canDownloadPdf || shareBusy !== null}
                onClick={() => onDownloadPdf(item, viewport)}
              >
                {shareBusy === "pdf" ? "Saving…" : "PDF"}
              </Button>
            </span>
          </Tooltip>
        </Box>

        <Box sx={{ p: 1.5 }}>
          <PreviewFrame item={item} viewport={viewport} />
        </Box>

        {item.status === "approved" ? (
          <Box sx={{ px: 2, pb: 2 }}>
            <Alert
              severity={
                item.wordpress_upload?.ok || item.wordpress_page_url
                  ? "success"
                  : item.wordpress_upload?.status === "not_configured"
                    ? "warning"
                    : item.wordpress_upload && !item.wordpress_upload.ok
                      ? "error"
                      : "success"
              }
              sx={{ mb: 1.5 }}
            >
              {item.wordpress_upload?.ok || item.wordpress_page_url
                ? "Design approved and uploaded to WordPress."
                : item.wordpress_custom_html || item.wordpress_package
                  ? item.wordpress_upload?.message ||
                    "Design approved. WordPress package ready; auto-upload pending site credentials."
                  : "Generating WordPress HTML/CSS/JS — refresh shortly."}
            </Alert>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {(item.wordpress_page_url || item.wordpress_upload?.link) && (
                <Button
                  size="small"
                  variant="contained"
                  component="a"
                  href={
                    item.wordpress_page_url ||
                    item.wordpress_upload?.link ||
                    undefined
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open WordPress page
                </Button>
              )}
              {(item.wordpress_edit_url || item.wordpress_upload?.editLink) && (
                <Button
                  size="small"
                  variant="outlined"
                  component="a"
                  href={
                    item.wordpress_edit_url ||
                    item.wordpress_upload?.editLink ||
                    undefined
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Edit in WordPress
                </Button>
              )}
              {(item.wordpress_custom_html ||
                item.wordpress_package?.custom_html) && (
                <Button
                  size="small"
                  variant="text"
                  startIcon={<DownloadOutlinedIcon />}
                  onClick={() =>
                    downloadTextFile(
                      "wordpress-custom-html.html",
                      item.wordpress_custom_html ||
                        item.wordpress_package?.custom_html ||
                        "",
                      "text/html",
                    )
                  }
                >
                  WordPress HTML
                </Button>
              )}
              {(item.production_html || item.wordpress_package?.html) && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() =>
                    downloadTextFile(
                      "index.html",
                      item.production_html ||
                        item.wordpress_package?.html ||
                        "",
                      "text/html",
                    )
                  }
                >
                  index.html
                </Button>
              )}
              {(item.production_css || item.wordpress_package?.css) && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() =>
                    downloadTextFile(
                      "style.css",
                      item.production_css || item.wordpress_package?.css || "",
                      "text/css",
                    )
                  }
                >
                  style.css
                </Button>
              )}
              {(item.production_javascript ||
                item.wordpress_package?.javascript) && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() =>
                    downloadTextFile(
                      "script.js",
                      item.production_javascript ||
                        item.wordpress_package?.javascript ||
                        "",
                      "text/javascript",
                    )
                  }
                >
                  script.js
                </Button>
              )}
            </Stack>
          </Box>
        ) : null}

        {item.decision_feedback ? (
          <Box sx={{ px: 2, pb: 2 }}>
            <Alert severity="warning">Feedback: {item.decision_feedback}</Alert>
          </Box>
        ) : null}
      </Paper>

      <Dialog
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        fullScreen
        PaperProps={{
          sx: {
            bgcolor: "background.default",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box
          sx={{
            px: 2,
            py: 1.25,
            display: "flex",
            alignItems: "center",
            gap: 1,
            borderBottom: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" fontWeight={700} noWrap>
              {displayTitle}
            </Typography>
            <Typography
              variant="caption"
              color="primary.main"
              fontWeight={700}
              noWrap
            >
              {agentInfo.summary}
            </Typography>
          </Box>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={viewport}
            onChange={(_, v) => {
              if (v) setViewport(v);
            }}
          >
            <ToggleButton value="desktop">Desktop</ToggleButton>
            <ToggleButton value="mobile">Mobile</ToggleButton>
          </ToggleButtonGroup>
          <FigmaExportButton
            conceptId={item.id}
            disabled={!canFigmaExport || isGeneratingStatus(item.status)}
          />
          <Tooltip title="Download PNG">
            <span>
              <IconButton
                disabled={!preview.canDownloadPng || shareBusy !== null}
                onClick={() => onDownloadPng(item, viewport)}
                aria-label={`Download ${label} PNG`}
              >
                <ImageOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Download PDF">
            <span>
              <IconButton
                disabled={!preview.canDownloadPdf || shareBusy !== null}
                onClick={() => onDownloadPdf(item, viewport)}
                aria-label={`Download ${label} PDF`}
              >
                <PictureAsPdfOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>
          <IconButton
            onClick={() => setFullscreenOpen(false)}
            aria-label="Exit full screen"
          >
            <CloseFullscreenOutlinedIcon />
          </IconButton>
        </Box>
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "minmax(0, 1fr) 360px",
            },
            gridTemplateRows: {
              xs: "minmax(240px, 1fr) minmax(280px, 42vh)",
              md: "1fr",
            },
          }}
        >
          <Box sx={{ minHeight: 0, p: { xs: 0, sm: 1.5 } }}>
            <PreviewFrame item={item} viewport={viewport} fullscreen />
          </Box>
          <Box
            sx={{
              borderLeft: { xs: 0, md: 1 },
              borderTop: { xs: 1, md: 0 },
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            <Box sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Request changes
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {agentInfo.agent} will update this design
                {item.model ? ` (${agentInfo.model})` : ""}.
              </Typography>
              {item.status === "approved" ? (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  Changes will move this design back to pending approval.
                </Alert>
              ) : null}
              {isGeneratingStatus(item.status) ? (
                <Alert severity="info" sx={{ mt: 1 }}>
                  AI is updating this design…
                </Alert>
              ) : null}
            </Box>
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                overflow: "auto",
                px: 2,
                py: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: 1,
              }}
            >
              {chatLoading && !chatMessages.length ? (
                <Stack alignItems="center" py={3}>
                  <CircularProgress size={24} />
                </Stack>
              ) : null}
              {!chatLoading && !chatMessages.length ? (
                <Typography variant="body2" color="text.secondary">
                  Describe what to change. Examples: “Make the hero darker”,
                  “Swap the CTA to Contact Us”, “Tighten mobile spacing”.
                </Typography>
              ) : null}
              {chatMessages.map((msg) => {
                const isUser = msg.role === "user";
                const isSystem = msg.role === "system";
                return (
                  <Box
                    key={msg.id}
                    sx={{
                      alignSelf: isUser ? "flex-end" : "flex-start",
                      maxWidth: "92%",
                      px: 1.25,
                      py: 1,
                      borderRadius: 2,
                      bgcolor: isUser
                        ? "primary.main"
                        : isSystem
                          ? "action.hover"
                          : "action.selected",
                      color: isUser ? "primary.contrastText" : "text.primary",
                      border: isSystem ? 1 : 0,
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                      {msg.body}
                    </Typography>
                  </Box>
                );
              })}
              {chatSending ? (
                <Stack direction="row" spacing={1} alignItems="center">
                  <CircularProgress size={16} />
                  <Typography variant="caption" color="text.secondary">
                    Sending to {agentInfo.agent}…
                  </Typography>
                </Stack>
              ) : null}
              <div ref={chatEndRef} />
            </Box>
            <Box
              sx={{
                p: 1.5,
                borderTop: 1,
                borderColor: "divider",
                display: "flex",
                gap: 1,
                alignItems: "flex-end",
              }}
            >
              <TextField
                fullWidth
                multiline
                maxRows={4}
                size="small"
                placeholder={
                  isRevisable(item.status)
                    ? "Suggest a change…"
                    : isGeneratingStatus(item.status)
                      ? "Wait for the current revision to finish…"
                      : "Chat unavailable for this status"
                }
                value={chatInput}
                disabled={
                  chatSending ||
                  !isRevisable(item.status) ||
                  !item.content_hash
                }
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendChat();
                  }
                }}
              />
              <IconButton
                color="primary"
                disabled={
                  chatSending ||
                  !chatInput.trim() ||
                  !isRevisable(item.status) ||
                  !item.content_hash
                }
                onClick={() => void sendChat()}
                aria-label="Send revision request"
              >
                <SendOutlinedIcon />
              </IconButton>
            </Box>
          </Box>
        </Box>
      </Dialog>
    </>
  );
}

export function DesignReviewView({ mode }: Props) {
  const [items, setItems] = React.useState<DesignConcept[]>([]);
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [shareError, setShareError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState("");
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [shareBusy, setShareBusy] = React.useState<"png" | "pdf" | null>(null);
  /** Default Grok so the existing 3-box review remains the landing view. */
  const [reviewTab, setReviewTab] = React.useState<DesignReviewTab>("grok");
  const enrichInFlight = React.useRef<string>("");

  const mergeConceptDetails = React.useCallback((details: DesignConcept[]) => {
    if (!details.length) return;
    setItems((prev) => {
      const byId = new Map(details.map((row) => [row.id, row]));
      return prev.map((row) => {
        const detail = byId.get(row.id);
        if (!detail) return row;
        return { ...row, ...detail, preview_loaded: true };
      });
    });
  }, []);

  const enrichPreviews = React.useCallback(
    async (list: DesignConcept[], nextSelectedId: string, tab: DesignReviewTab) => {
      const ids = visibleConceptIds(list, tab, nextSelectedId).filter((id) => {
        const row = list.find((item) => item.id === id);
        return row ? conceptNeedsPreview(row) : false;
      });
      if (!ids.length) return;

      const key = ids.slice().sort().join(",");
      if (enrichInFlight.current === key) return;
      enrichInFlight.current = key;
      try {
        const res = await fetch(
          `/api/v1/design-concepts?ids=${encodeURIComponent(ids.join(","))}`,
        );
        const body = await res.json();
        if (!res.ok) return;
        mergeConceptDetails((body.items ?? []) as DesignConcept[]);
      } finally {
        if (enrichInFlight.current === key) enrichInFlight.current = "";
      }
    },
    [mergeConceptDetails],
  );

  const load = React.useCallback(async (options?: { quiet?: boolean }) => {
    if (!options?.quiet) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const res = await fetch("/api/v1/design-concepts?limit=24");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed to load");
      const list = (body.items ?? []) as DesignConcept[];

      setSelectedId((prev) => {
        if (prev && list.some((i) => i.id === prev)) return prev;
        const reviewable = list.find((i) => isReviewable(i.status));
        return reviewable?.id ?? list[0]?.id ?? "";
      });
      setItems((prev) => {
        // Keep already-fetched previews across quiet polls.
        if (!options?.quiet || !prev.length) return list;
        const prevById = new Map(prev.map((row) => [row.id, row]));
        return list.map((row) => {
          const existing = prevById.get(row.id);
          if (
            existing?.preview_loaded &&
            existing.content_hash === row.content_hash &&
            existing.status === row.status
          ) {
            return {
              ...row,
              ...existing,
              status: row.status,
              content_hash: row.content_hash,
              summary: row.summary,
              title: row.title,
              approval_status: row.approval_status,
              preview_loaded: true,
            };
          }
          return row;
        });
      });
      setLoadError(null);
    } finally {
      if (!options?.quiet) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load().catch((e) =>
      setLoadError(e instanceof Error ? e.message : "Failed to load"),
    );
  }, [load]);

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const batch = React.useMemo(() => pickParallelBatch(items), [items]);

  React.useEffect(() => {
    if (!items.length) return;
    void enrichPreviews(items, selectedId, reviewTab);
  }, [items, selectedId, reviewTab, enrichPreviews]);

  const upsertConcept = React.useCallback((concept: DesignConcept) => {
    setItems((prev) => {
      const idx = prev.findIndex((row) => row.id === concept.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = { ...next[idx], ...concept, preview_loaded: true };
        return next;
      }
      return [{ ...concept, preview_loaded: true }, ...prev];
    });
    setSelectedId(concept.id);
  }, []);

  const batchGenerating = React.useMemo(() => {
    const visible = [
      ...AGENT_COLUMNS.map((provider) => batch.byProvider[provider]),
      batch.anthropicApi,
    ];
    return visible.some(
      (concept) => concept && isGeneratingStatus(concept.status),
    );
  }, [batch]);

  React.useEffect(() => {
    if (!batchGenerating) return;
    const timer = window.setInterval(() => {
      void load({ quiet: true }).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [batchGenerating, load]);

  const decide = async (decision: "approved" | "rejected") => {
    if (!selected?.content_hash) return;
    setBusy(true);
    setShareError(null);
    try {
      const res = await fetch(`/api/v1/design-concepts/${selected.id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          contentHash: selected.content_hash,
          feedback: decision === "rejected" ? feedback : null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Decision failed");
      setNotice(
        body.notice ??
          (decision === "approved"
            ? "Design marked approved. Other agent concepts for this meeting were superseded."
            : "Design marked rejected. Other Claude / ChatGPT / Gemini concepts stay available to review."),
      );
      setRejectOpen(false);
      setApproveOpen(false);
      if (decision === "approved") {
        for (const delay of [8000, 20000, 45000]) {
          window.setTimeout(() => {
            void load({ quiet: true }).catch(() => undefined);
          }, delay);
        }
      }
      setFeedback("");
      await load({ quiet: true });
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "Decision failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPng = async (
    item: DesignConcept,
    viewport: "desktop" | "mobile",
  ) => {
    const preview = conceptPreviewState(item, viewport);
    if (!preview.canDownloadPng) return;
    setShareBusy("png");
    setShareError(null);
    try {
      await downloadDesignPng({
        ...preview.shareExportInput,
        filename: shareFilename(item, "png"),
      });
      setNotice(`PNG downloaded (${DESIGN_PROVIDER_LABEL[conceptProvider(item) ?? "anthropic"]}) — ready to send to the client.`);
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "PNG download failed");
    } finally {
      setShareBusy(null);
    }
  };

  const handleDownloadPdf = async (
    item: DesignConcept,
    viewport: "desktop" | "mobile",
  ) => {
    const preview = conceptPreviewState(item, viewport);
    if (!preview.canDownloadPdf) return;
    setShareBusy("pdf");
    setShareError(null);
    try {
      await downloadDesignPdf({
        ...preview.shareExportInput,
        filename: shareFilename(item, "pdf"),
      });
      setNotice(`PDF downloaded (${DESIGN_PROVIDER_LABEL[conceptProvider(item) ?? "anthropic"]}) — ready to send to the client.`);
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setShareBusy(null);
    }
  };

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Design Review"
        description={
          mode === "portal"
            ? "Compare ChatGPT, Claude, and Gemini concepts side by side. Expand, download PNG/PDF, then approve the one you want."
            : "Each run creates ChatGPT, Claude, and Gemini concepts in three boxes. Expand, download PNG/PDF, then approve the selected design."
        }
      />

      {loadError ? (
        <ErrorState
          title="Design review error"
          description={loadError}
          onRetry={() => void load()}
        />
      ) : null}
      {shareError ? (
        <Alert severity="error" onClose={() => setShareError(null)}>
          {shareError}
        </Alert>
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      {!loading && !loadError ? (
        <Tabs
          value={reviewTab}
          onChange={(_e, value: DesignReviewTab) => setReviewTab(value)}
          variant="scrollable"
          allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: "divider" }}
        >
          <Tab label="Claude Design" value="claude" />
          <Tab label="Grok Designs" value="grok" />
        </Tabs>
      ) : null}

      {loading ? (
        <LoadingSkeleton variant="page" />
      ) : loadError ? null : reviewTab === "grok" ? (
        !items.length ? (
          <EmptyState
            title="No design concepts yet"
            description="When the transcript design workflow finishes, ChatGPT, Claude, and Gemini previews appear here as three boxes for review and client sharing."
          />
        ) : (
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: {
                xs: "1fr",
                lg: "repeat(3, minmax(0, 1fr))",
              },
              alignItems: "stretch",
            }}
          >
            {AGENT_COLUMNS.map((provider) => (
              <DesignAgentBox
                key={provider}
                provider={provider}
                item={batch.byProvider[provider] ?? null}
                expectingGeneration={batchGenerating}
                busy={busy}
                shareBusy={shareBusy}
                onApprove={(item) => {
                  setSelectedId(item.id);
                  setApproveOpen(true);
                }}
                onReject={(item) => {
                  setSelectedId(item.id);
                  setRejectOpen(true);
                }}
                onDownloadPng={handleDownloadPng}
                onDownloadPdf={handleDownloadPdf}
                onRefresh={load}
                onConceptUpdated={upsertConcept}
                onNotice={(message) => setNotice(message)}
                onError={(message) => setShareError(message)}
              />
            ))}
          </Box>
        )
      ) : !batch.anthropicApi ? (
        <EmptyState
          title="No Claude design yet"
          description="When the Anthropic-key Claude design finishes for this transcript, the preview appears here for review, download, and approval."
        />
      ) : (
        <Box
          sx={{
            maxWidth: { xs: "100%", md: 560, lg: 640 },
            width: "100%",
          }}
        >
          <DesignAgentBox
            provider="anthropic"
            item={batch.anthropicApi}
            expectingGeneration={batchGenerating}
            busy={busy}
            shareBusy={shareBusy}
            onApprove={(item) => {
              setSelectedId(item.id);
              setApproveOpen(true);
            }}
            onReject={(item) => {
              setSelectedId(item.id);
              setRejectOpen(true);
            }}
            onDownloadPng={handleDownloadPng}
            onDownloadPdf={handleDownloadPdf}
            onRefresh={load}
            onConceptUpdated={upsertConcept}
            onNotice={(message) => setNotice(message)}
            onError={(message) => setShareError(message)}
          />
        </Box>
      )}

      <Dialog open={approveOpen} onClose={() => setApproveOpen(false)}>
        <DialogTitle>Approve this design?</DialogTitle>
        <DialogContent>
          <Typography>
            Yes records approval of this design concept version in the dashboard.
            It does not publish a live website yet.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApproveOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            color="success"
            disabled={busy}
            onClick={() => void decide("approved")}
          >
            Yes, approve
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={rejectOpen} onClose={() => setRejectOpen(false)}>
        <DialogTitle>Reject this design?</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            margin="dense"
            label="Optional notes (kept on this concept)"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            disabled={busy}
            onClick={() => void decide("rejected")}
          >
            No, reject design
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
