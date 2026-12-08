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
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  ToggleButton,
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
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusChip,
} from "@/components/ui";
import { designAgentHeadline } from "@/lib/design/providerRotation";
import {
  downloadDesignPdf,
  downloadDesignPng,
  downloadTextFile,
  pickPreviewImageUrl,
  preparePrototypeHtmlForPreview,
  safeDisplayText,
} from "./designShareDownloads";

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
  client_email?: string | null;
  design_version_label?: string | null;
  drive_transcript_file_name?: string | null;
  approval_status?: string | null;
  provider?: string | null;
  model?: string | null;
  design_provider?: string | null;
  design_provider_label?: string | null;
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

function isReviewable(status: string) {
  return status === "ready" || status === "awaiting_approval";
}

function versionLabel(item: DesignConcept) {
  return (
    item.design_version_label ||
    `v${item.version_number}`
  );
}

function shareFilename(item: DesignConcept, ext: "png" | "pdf") {
  const base = `${versionLabel(item)}_${safeDisplayText(item.title, "design")}`
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 80);
  return `${base || "design-preview"}.${ext}`;
}

export function DesignReviewView({ mode }: Props) {
  const [items, setItems] = React.useState<DesignConcept[]>([]);
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [viewport, setViewport] = React.useState<"desktop" | "mobile">("desktop");
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [shareError, setShareError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState("");
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [fullscreenOpen, setFullscreenOpen] = React.useState(false);
  const [shareBusy, setShareBusy] = React.useState<"png" | "pdf" | null>(null);

  const load = React.useCallback(async (options?: { quiet?: boolean }) => {
    if (!options?.quiet) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const res = await fetch("/api/v1/design-concepts?limit=30");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed to load");
      const list = (body.items ?? []) as DesignConcept[];
      setItems(list);
      setLoadError(null);
      setSelectedId((prev) => {
        if (prev && list.some((i) => i.id === prev)) return prev;
        const reviewable = list.find((i) => isReviewable(i.status));
        return reviewable?.id ?? list[0]?.id ?? "";
      });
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
  const previewUrl =
    viewport === "mobile"
      ? selected?.mobile_preview_data_url
      : selected?.desktop_preview_data_url;
  // Approved packages often store multi-file html (links to style.css). Prefer
  // the original interactive prototype, then inlined WordPress custom HTML.
  const rawHtmlPreview =
    selected?.prototype_html?.trim() ||
    selected?.wordpress_custom_html?.trim() ||
    selected?.wordpress_package?.custom_html?.trim() ||
    "";
  const htmlPreview = rawHtmlPreview
    ? preparePrototypeHtmlForPreview(rawHtmlPreview)
    : "";
  const useHtmlPreview = Boolean(htmlPreview);
  const canExpand = useHtmlPreview || Boolean(previewUrl);
  const shareImageUrl = pickPreviewImageUrl({
    current: previewUrl,
    desktop: selected?.desktop_preview_data_url,
    mobile: selected?.mobile_preview_data_url,
  });
  const canDownloadPng = Boolean(shareImageUrl || htmlPreview);
  const canDownloadPdf = Boolean(shareImageUrl || htmlPreview);

  const displayTitle = selected
    ? safeDisplayText(
        selected.title,
        safeDisplayText(selected.design_version_label, "Design concept"),
      )
    : "Design concept";
  const generatedAt = selected?.created_at
    ? new Date(selected.created_at).toLocaleString()
    : null;
  const agentInfo = selected
    ? designAgentHeadline({
        provider:
          selected.design_provider || selected.provider || null,
        providerLabel: selected.design_provider_label || null,
        model: selected.model || null,
      })
    : null;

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

  const shareExportInput = selected
    ? {
        currentPreviewUrl: previewUrl,
        desktopPreviewUrl: selected.desktop_preview_data_url,
        mobilePreviewUrl: selected.mobile_preview_data_url,
        html: htmlPreview,
        viewportWidth: viewport === "mobile" ? 390 : 1280,
        // Export the same HTML prototype the reviewer is looking at.
        preferHtml: useHtmlPreview,
      }
    : null;

  const handleDownloadPng = async () => {
    if (!selected || !shareExportInput) return;
    setShareBusy("png");
    setShareError(null);
    try {
      await downloadDesignPng({
        ...shareExportInput,
        filename: shareFilename(selected, "png"),
      });
      setNotice("PNG downloaded — ready to send to the client.");
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "PNG download failed");
    } finally {
      setShareBusy(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selected || !shareExportInput) return;
    setShareBusy("pdf");
    setShareError(null);
    try {
      await downloadDesignPdf({
        ...shareExportInput,
        filename: shareFilename(selected, "pdf"),
      });
      setNotice("PDF downloaded — ready to send to the client.");
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setShareBusy(null);
    }
  };

  const renderPreviewFrame = (opts: { fullscreen?: boolean }) => {
    const fullscreen = Boolean(opts.fullscreen);
    const frameHeight = fullscreen
      ? "100%"
      : viewport === "mobile"
        ? { xs: 520, md: 640 }
        : { xs: 420, md: 620 };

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
          p: useHtmlPreview ? 0 : { xs: 1, sm: 2 },
        }}
      >
        {useHtmlPreview ? (
          <Box
            sx={{
              width: viewport === "mobile" ? { xs: "100%", sm: 390 } : "100%",
              maxWidth: "100%",
              height: fullscreen
                ? "100%"
                : viewport === "mobile"
                  ? { xs: 560, md: 700 }
                  : { xs: 460, md: 620 },
              mx: "auto",
              // Website canvas stays light; chrome around it follows app theme.
              bgcolor: "#ffffff",
              border: 1,
              borderColor: "divider",
              boxShadow: fullscreen
                ? "none"
                : (theme) =>
                    viewport === "mobile"
                      ? theme.shadows[4]
                      : theme.shadows[1],
            }}
          >
            <iframe
              title={`${viewport} HTML prototype`}
              srcDoc={htmlPreview}
              // allow-scripts: in-page hash routing works.
              // Do NOT add allow-same-origin — relative hrefs would navigate this
              // iframe into the Next.js app (e.g. Design Review) instead of
              // staying inside the prototype.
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
        ) : (
          <Typography sx={{ p: 6 }} color="text.secondary" align="center">
            Preview not ready yet ({selected?.status ?? "unknown"}).
          </Typography>
        )}
      </Box>
    );
  };

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Design Review"
        description={
          mode === "portal"
            ? "Compare Claude, ChatGPT, and Gemini concepts from your meeting. Expand, download PNG/PDF, then approve the one you want."
            : "Each run creates Claude, ChatGPT, and Gemini concepts. Expand, download PNG/PDF, then approve the selected design."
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

      {loading ? (
        <LoadingSkeleton variant="page" />
      ) : !loadError && !items.length ? (
        <EmptyState
          title="No design concepts yet"
          description="When the transcript design workflow finishes, Claude, ChatGPT, and Gemini previews appear here for review and client sharing."
        />
      ) : items.length ? (
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: {
              xs: "1fr",
              md: "minmax(240px, 300px) minmax(0, 1fr)",
            },
            alignItems: "start",
          }}
        >
          <Paper
            variant="outlined"
            sx={{
              p: 1,
              position: { md: "sticky" },
              top: { md: 16 },
              maxHeight: { md: "calc(100vh - 120px)" },
              overflow: "auto",
            }}
          >
            <Typography
              variant="subtitle2"
              sx={{ px: 1.5, pt: 1, pb: 0.5, color: "text.secondary" }}
            >
              Versions
            </Typography>
            <List disablePadding dense>
              {items.map((item) => {
                const selectedItem = item.id === selectedId;
                return (
                  <ListItemButton
                    key={item.id}
                    selected={selectedItem}
                    onClick={() => setSelectedId(item.id)}
                    sx={{
                      borderRadius: 2,
                      mb: 0.5,
                      alignItems: "flex-start",
                      py: 1.25,
                    }}
                  >
                    <ListItemText
                      primary={
                        <Typography
                          variant="body2"
                          fontWeight={selectedItem ? 700 : 600}
                          noWrap
                        >
                          {versionLabel(item)}
                        </Typography>
                      }
                      secondary={
                        <Stack spacing={0.75} sx={{ mt: 0.5 }}>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {safeDisplayText(
                              item.title,
                              safeDisplayText(item.design_version_label, "Concept"),
                            )}
                          </Typography>
                          <Typography variant="caption" color="primary.main" fontWeight={600}>
                            {
                              designAgentHeadline({
                                provider:
                                  item.design_provider || item.provider || null,
                                providerLabel: item.design_provider_label || null,
                                model: item.model || null,
                              }).summary
                            }
                          </Typography>
                          <StatusChip status={item.status} />
                        </Stack>
                      }
                      slotProps={{
                        secondary: { component: "div" },
                      }}
                    />
                  </ListItemButton>
                );
              })}
            </List>
          </Paper>

          <Stack spacing={2}>
            {selected ? (
              <Paper variant="outlined" sx={{ overflow: "hidden" }}>
                <Box sx={{ px: { xs: 2, sm: 2.5 }, pt: 2.5, pb: 2 }}>
                  <Stack
                    direction={{ xs: "column", lg: "row" }}
                    spacing={2}
                    justifyContent="space-between"
                    alignItems={{ lg: "flex-start" }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="h5" component="h2" gutterBottom>
                        {displayTitle}
                      </Typography>
                      {selected.summary ? (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ mb: 1.5, maxWidth: 720 }}
                        >
                          {safeDisplayText(selected.summary, "")}
                        </Typography>
                      ) : null}
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <StatusChip status={selected.status} />
                        <Chip
                          size="small"
                          label={`Approval: ${selected.approval_status || "pending"}`}
                          variant="outlined"
                        />
                      </Stack>
                      <Stack
                        direction="row"
                        spacing={2}
                        flexWrap="wrap"
                        useFlexGap
                        sx={{ mt: 1.5 }}
                      >
                        {selected.client_email ? (
                          <Typography variant="caption" color="text.secondary">
                            Client · {selected.client_email}
                          </Typography>
                        ) : null}
                        <Typography variant="caption" color="text.secondary">
                          Version · {versionLabel(selected)}
                        </Typography>
                        {generatedAt ? (
                          <Typography variant="caption" color="text.secondary">
                            Generated · {generatedAt}
                          </Typography>
                        ) : null}
                      </Stack>

                      {agentInfo ? (
                        <Box
                          sx={{
                            mt: 2,
                            p: 1.75,
                            borderRadius: 2,
                            border: 1,
                            borderColor: "primary.main",
                            bgcolor: (theme) =>
                              theme.palette.mode === "dark"
                                ? "rgba(74, 134, 247, 0.14)"
                                : "rgba(37, 99, 235, 0.08)",
                            color: "text.primary",
                            maxWidth: 560,
                          }}
                        >
                          <Stack direction="row" spacing={1.5} alignItems="flex-start">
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
                              <Typography variant="h6" component="p" sx={{ lineHeight: 1.3 }}>
                                {agentInfo.agent}
                              </Typography>
                              <Typography variant="body2" color="text.secondary">
                                Model version:{" "}
                                <Box
                                  component="span"
                                  sx={{
                                    fontWeight: 700,
                                    color: "text.primary",
                                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                  }}
                                >
                                  {agentInfo.model}
                                </Box>
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                                This design concept was generated by {agentInfo.agent}
                                {agentInfo.model !== "version not recorded"
                                  ? ` (${agentInfo.model})`
                                  : ""}
                                .
                              </Typography>
                            </Box>
                          </Stack>
                        </Box>
                      ) : null}
                    </Box>

                    {isReviewable(selected.status) ? (
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <Button
                          variant="contained"
                          color="success"
                          disabled={busy}
                          startIcon={<CheckCircleOutlineIcon />}
                          onClick={() => setApproveOpen(true)}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="outlined"
                          color="error"
                          disabled={busy}
                          startIcon={<HighlightOffOutlinedIcon />}
                          onClick={() => setRejectOpen(true)}
                        >
                          Reject
                        </Button>
                      </Stack>
                    ) : null}
                  </Stack>

                  {!selected.live_ai ? (
                    <Alert severity="info" sx={{ mt: 2 }}>
                      AI output is stub until Anthropic is live-verified in n8n.
                      Previews may be placeholders until the renderer is configured.
                    </Alert>
                  ) : null}
                </Box>

                <Divider />

                <Box
                  sx={{
                    px: { xs: 1.5, sm: 2 },
                    py: 1.25,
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
                    aria-label="Preview viewport"
                    sx={{
                      bgcolor: "background.paper",
                      border: 1,
                      borderColor: "divider",
                      "& .MuiToggleButton-root": {
                        color: "text.secondary",
                        border: 0,
                        px: 1.5,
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
                      <ComputerOutlinedIcon fontSize="small" sx={{ mr: 0.75 }} />
                      Desktop
                    </ToggleButton>
                    <ToggleButton value="mobile" aria-label="Mobile preview">
                      <PhoneIphoneOutlinedIcon fontSize="small" sx={{ mr: 0.75 }} />
                      Mobile
                    </ToggleButton>
                  </ToggleButtonGroup>

                  <Box sx={{ flexGrow: 1 }} />

                  <Tooltip title="Expand to full screen">
                    <span>
                      <IconButton
                        color="primary"
                        disabled={!canExpand}
                        onClick={() => setFullscreenOpen(true)}
                        aria-label="Expand design preview"
                      >
                        <FullscreenOutlinedIcon />
                      </IconButton>
                    </span>
                  </Tooltip>

                  <Tooltip
                    title={
                      canDownloadPng
                        ? "Download design PNG for client review"
                        : "PNG export not available yet"
                    }
                  >
                    <span>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ImageOutlinedIcon />}
                        disabled={!canDownloadPng || shareBusy !== null}
                        onClick={() => void handleDownloadPng()}
                      >
                        {shareBusy === "png" ? "Saving…" : "PNG"}
                      </Button>
                    </span>
                  </Tooltip>

                  <Tooltip
                    title={
                      canDownloadPdf
                        ? "Download design PDF for client approval"
                        : "PDF export not available yet"
                    }
                  >
                    <span>
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<PictureAsPdfOutlinedIcon />}
                        disabled={!canDownloadPdf || shareBusy !== null}
                        onClick={() => void handleDownloadPdf()}
                      >
                        {shareBusy === "pdf" ? "Saving…" : "PDF"}
                      </Button>
                    </span>
                  </Tooltip>
                </Box>

                <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
                  {renderPreviewFrame({})}
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 1 }}
                  >
                    {useHtmlPreview
                      ? "Interactive HTML prototype — use expand for a full-screen review, then download PNG/PDF for the client."
                      : canDownloadPng
                        ? "Image preview — expand for full screen, or download PNG/PDF to send for approval."
                        : "Waiting for a renderable preview."}
                  </Typography>
                </Box>

                {selected.status === "approved" ? (
                  <Box sx={{ px: { xs: 2, sm: 2.5 }, pb: 2.5 }}>
                    <Alert
                      severity={
                        selected.wordpress_upload?.ok ||
                        selected.wordpress_page_url
                          ? "success"
                          : selected.wordpress_upload?.status === "not_configured"
                            ? "warning"
                            : selected.wordpress_upload &&
                                !selected.wordpress_upload.ok
                              ? "error"
                              : "success"
                      }
                      sx={{ mb: 1.5 }}
                    >
                      {selected.wordpress_upload?.ok ||
                      selected.wordpress_page_url
                        ? "Design approved and uploaded to WordPress."
                        : selected.wordpress_custom_html ||
                            selected.wordpress_package
                          ? selected.wordpress_upload?.message ||
                            "Design approved. WordPress package ready; auto-upload pending site credentials."
                          : "Generating WordPress HTML/CSS/JS — refresh shortly."}
                    </Alert>

                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      {(selected.wordpress_page_url ||
                        selected.wordpress_upload?.link) && (
                        <Button
                          variant="contained"
                          component="a"
                          href={
                            selected.wordpress_page_url ||
                            selected.wordpress_upload?.link ||
                            undefined
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open WordPress page
                        </Button>
                      )}
                      {(selected.wordpress_edit_url ||
                        selected.wordpress_upload?.editLink) && (
                        <Button
                          variant="outlined"
                          component="a"
                          href={
                            selected.wordpress_edit_url ||
                            selected.wordpress_upload?.editLink ||
                            undefined
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Edit in WordPress
                        </Button>
                      )}
                      {(selected.wordpress_custom_html ||
                        selected.wordpress_package?.custom_html) && (
                        <Button
                          variant="text"
                          startIcon={<DownloadOutlinedIcon />}
                          onClick={() =>
                            downloadTextFile(
                              "wordpress-custom-html.html",
                              selected.wordpress_custom_html ||
                                selected.wordpress_package?.custom_html ||
                                "",
                              "text/html",
                            )
                          }
                        >
                          WordPress HTML
                        </Button>
                      )}
                      {(selected.production_html ||
                        selected.wordpress_package?.html) && (
                        <Button
                          variant="text"
                          onClick={() =>
                            downloadTextFile(
                              "index.html",
                              selected.production_html ||
                                selected.wordpress_package?.html ||
                                "",
                              "text/html",
                            )
                          }
                        >
                          index.html
                        </Button>
                      )}
                      {(selected.production_css ||
                        selected.wordpress_package?.css) && (
                        <Button
                          variant="text"
                          onClick={() =>
                            downloadTextFile(
                              "style.css",
                              selected.production_css ||
                                selected.wordpress_package?.css ||
                                "",
                              "text/css",
                            )
                          }
                        >
                          style.css
                        </Button>
                      )}
                      {(selected.production_javascript ||
                        selected.wordpress_package?.javascript) && (
                        <Button
                          variant="text"
                          onClick={() =>
                            downloadTextFile(
                              "script.js",
                              selected.production_javascript ||
                                selected.wordpress_package?.javascript ||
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

                {selected.decision_feedback ? (
                  <Box sx={{ px: { xs: 2, sm: 2.5 }, pb: 2.5 }}>
                    <Alert severity="warning">
                      Feedback: {selected.decision_feedback}
                    </Alert>
                  </Box>
                ) : null}
              </Paper>
            ) : null}
          </Stack>
        </Box>
      ) : null}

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
            {agentInfo ? (
              <Typography variant="caption" color="primary.main" fontWeight={700} noWrap>
                {agentInfo.summary}
              </Typography>
            ) : null}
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
          <Tooltip title="Download PNG">
            <span>
              <IconButton
                disabled={!canDownloadPng || shareBusy !== null}
                onClick={() => void handleDownloadPng()}
                aria-label="Download PNG"
              >
                <ImageOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Download PDF">
            <span>
              <IconButton
                disabled={!canDownloadPdf || shareBusy !== null}
                onClick={() => void handleDownloadPdf()}
                aria-label="Download PDF"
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
        <Box sx={{ flex: 1, minHeight: 0, p: { xs: 0, sm: 1.5 } }}>
          {renderPreviewFrame({ fullscreen: true })}
        </Box>
      </Dialog>
    </Stack>
  );
}
