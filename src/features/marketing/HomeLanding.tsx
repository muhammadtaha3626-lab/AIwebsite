"use client";

import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import HubOutlinedIcon from "@mui/icons-material/HubOutlined";
import LayersOutlinedIcon from "@mui/icons-material/LayersOutlined";
import {
  Box,
  Button,
  Chip,
  Container,
  Link as MuiLink,
  Stack,
  Typography,
  useColorScheme,
} from "@mui/material";
import { ColorModeToggle } from "@/components/shell/ShellActions";
import { APP_NAME, ROUTES } from "@/config/app";

const STEPS = [
  {
    n: "01",
    title: "Onboard",
    body: "Create the client, lock isolation, and provision their workspace.",
  },
  {
    n: "02",
    title: "Capture",
    body: "Pull meeting notes and transcripts into structured requirements.",
  },
  {
    n: "03",
    title: "Draft",
    body: "Generate Elementor-ready website drafts through n8n workflows.",
  },
  {
    n: "04",
    title: "Approve",
    body: "Clients review exact versions in the portal and leave feedback.",
  },
  {
    n: "05",
    title: "Publish",
    body: "Agency authorises the approved hash and ships to WordPress.",
  },
] as const;

const CAPABILITIES = [
  {
    title: "Client & project control",
    description:
      "One agency console for clients, briefs, and delivery with strict data isolation.",
    icon: GroupsOutlinedIcon,
  },
  {
    title: "Requirements to website",
    description:
      "Meetings become structured requirements, then AI-assisted drafts via n8n.",
    icon: AutoAwesomeOutlinedIcon,
  },
  {
    title: "Review, approve, publish",
    description:
      "Exact version + content-hash gates. Nothing goes live without agency authority.",
    icon: FactCheckOutlinedIcon,
  },
  {
    title: "Connected production flow",
    description:
      "Drive, WordPress/Elementor, QA, and backups run as durable workflows.",
    icon: HubOutlinedIcon,
  },
] as const;

const PIPELINE = [
  { label: "Client onboarded", status: "Done", tone: "done" },
  { label: "Meeting captured — requirements", status: "Done", tone: "done" },
  {
    label: "AI draft via n8n — Elementor-ready",
    status: "Done",
    tone: "done",
  },
  { label: "Client review in portal", status: "In review", tone: "review" },
  { label: "Publish to WordPress", status: "Locked", tone: "locked" },
] as const;

/** Resolve active scheme — with cssVariables, theme.palette.mode stays on the default scheme. */
function useResolvedDark() {
  const { mode, systemMode } = useColorScheme();
  const resolved = mode === "system" ? systemMode : mode;
  return resolved === "dark";
}

function useLandingTokens() {
  const isDark = useResolvedDark();
  return {
    isDark,
    bg: isDark ? "#0B0D11" : "#FFFFFF",
    surface: isDark ? "#12151C" : "#FFFFFF",
    surfaceAlt: isDark ? "#161A22" : "#F8FAFC",
    surfaceRaised: isDark ? "#1A1F2A" : "#EFF6FF",
    border: isDark ? "rgba(74,134,247,0.2)" : "rgba(37,99,235,0.12)",
    text: isDark ? "#F4F7FB" : "#0F172A",
    muted: isDark ? "#9AA3B2" : "#64748B",
    primary: isDark ? "#4A86F7" : "#2563EB",
    primarySoft: isDark ? "rgba(74,134,247,0.14)" : "rgba(37,99,235,0.1)",
    success: isDark ? "#3DDC97" : "#059669",
    successSoft: isDark ? "rgba(61,220,151,0.14)" : "rgba(5,150,105,0.12)",
    locked: isDark ? "#9AA3B2" : "#64748B",
    lockedSoft: isDark ? "rgba(154,163,178,0.16)" : "rgba(100,116,139,0.16)",
  };
}

type Tokens = ReturnType<typeof useLandingTokens>;

function LogoMark({ tokens }: { tokens: Tokens }) {
  return (
    <Box
      sx={{
        width: 28,
        height: 28,
        borderRadius: 1.5,
        display: "grid",
        placeItems: "center",
        bgcolor: tokens.primarySoft,
        color: tokens.primary,
        flexShrink: 0,
      }}
    >
      <LayersOutlinedIcon sx={{ fontSize: 18 }} />
    </Box>
  );
}

function StatusChip({
  tokens,
  tone,
  label,
}: {
  tokens: Tokens;
  tone: "done" | "review" | "locked";
  label: string;
}) {
  const map = {
    done: { bg: tokens.successSoft, color: tokens.success },
    review: { bg: tokens.primarySoft, color: tokens.primary },
    locked: { bg: tokens.lockedSoft, color: tokens.locked },
  } as const;
  const style = map[tone];
  return (
    <Chip
      label={label}
      size="small"
      sx={{
        height: 24,
        bgcolor: style.bg,
        color: style.color,
        fontWeight: 600,
        fontSize: "0.7rem",
        borderRadius: 999,
        "& .MuiChip-label": { px: 1.25 },
      }}
    />
  );
}

function DeliveryPipelineCard({ tokens }: { tokens: Tokens }) {
  return (
    <Box
      sx={{
        p: 2.5,
        borderRadius: 3,
        bgcolor: tokens.surface,
        border: `1px solid ${tokens.border}`,
        boxShadow: tokens.isDark
          ? "0 24px 60px rgba(0,0,0,0.35)"
          : "0 18px 48px rgba(37,99,235,0.12)",
      }}
    >
      <Typography
        variant="subtitle2"
        sx={{ color: tokens.text, mb: 2, fontWeight: 700 }}
      >
        Delivery pipeline
      </Typography>
      <Stack spacing={1.25}>
        {PIPELINE.map((row) => (
          <Box
            key={row.label}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
              px: 1.5,
              py: 1.25,
              borderRadius: 2,
              bgcolor: tokens.surfaceAlt,
              border: `1px solid ${tokens.border}`,
            }}
          >
            <Typography variant="body2" sx={{ color: tokens.text }}>
              {row.label}
            </Typography>
            <StatusChip tokens={tokens} tone={row.tone} label={row.status} />
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

function FlowDiagram({ tokens }: { tokens: Tokens }) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={1.5}
      alignItems="center"
      justifyContent="center"
      sx={{ mb: 3 }}
    >
      <Box
        sx={{
          width: { xs: "100%", sm: 160 },
          height: 88,
          borderRadius: 2,
          bgcolor: tokens.surfaceAlt,
          border: `1px solid ${tokens.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 1,
        }}
      >
        {[0, 1, 2].map((i) => (
          <Box
            key={i}
            sx={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              bgcolor: tokens.primarySoft,
              border: `1px solid ${tokens.primary}`,
              opacity: 1 - i * 0.2,
            }}
          />
        ))}
      </Box>
      <Typography sx={{ color: tokens.muted, px: 0.5 }}>→</Typography>
      <Box
        sx={{
          width: { xs: "100%", sm: 160 },
          height: 88,
          borderRadius: 2,
          bgcolor: tokens.surfaceAlt,
          border: `1px solid ${tokens.border}`,
          p: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
          justifyContent: "center",
        }}
      >
        {[1, 0.75, 0.55].map((w, i) => (
          <Box
            key={i}
            sx={{
              height: 8,
              width: `${w * 100}%`,
              borderRadius: 999,
              bgcolor: i === 0 ? tokens.primary : tokens.border,
            }}
          />
        ))}
      </Box>
      <Typography sx={{ color: tokens.muted, px: 0.5 }}>→</Typography>
      <Box
        sx={{
          width: { xs: "100%", sm: 180 },
          height: 88,
          borderRadius: 2,
          bgcolor: tokens.surfaceAlt,
          border: `1px solid ${tokens.border}`,
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
        }}
      >
        <Box
          sx={{
            height: 10,
            borderRadius: 1,
            bgcolor: tokens.primarySoft,
            border: `1px solid ${tokens.border}`,
          }}
        />
        <Box
          sx={{
            flex: 1,
            borderRadius: 1,
            bgcolor: tokens.isDark ? "rgba(244,247,251,0.04)" : "rgba(15,23,42,0.04)",
            border: `1px dashed ${tokens.border}`,
          }}
        />
      </Box>
    </Stack>
  );
}

function DashboardPreview({ tokens }: { tokens: Tokens }) {
  return (
    <Box
      sx={{
        height: 180,
        borderRadius: 2,
        bgcolor: tokens.isDark ? "#0E1117" : "#F1F5F9",
        border: `1px solid ${tokens.border}`,
        display: "grid",
        gridTemplateColumns: "56px 1fr",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          bgcolor: tokens.isDark ? "#0A0C10" : "#E2E8F0",
          borderRight: `1px solid ${tokens.border}`,
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 1,
        }}
      >
        {[1, 0.7, 0.7, 0.5].map((o, i) => (
          <Box
            key={i}
            sx={{
              height: 8,
              borderRadius: 999,
              bgcolor: tokens.primary,
              opacity: o,
            }}
          />
        ))}
      </Box>
      <Box sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
        <Stack direction="row" spacing={1}>
          {[1, 2, 3].map((i) => (
            <Box
              key={i}
              sx={{
                flex: 1,
                height: 42,
                borderRadius: 1.5,
                bgcolor: tokens.surfaceRaised,
                border: `1px solid ${tokens.border}`,
              }}
            />
          ))}
        </Stack>
        <Box
          sx={{
            flex: 1,
            borderRadius: 1.5,
            bgcolor: tokens.surfaceRaised,
            border: `1px solid ${tokens.border}`,
            p: 1,
            display: "flex",
            flexDirection: "column",
            gap: 0.75,
          }}
        >
          {[0.9, 0.7, 0.55].map((w, i) => (
            <Box
              key={i}
              sx={{
                height: 7,
                width: `${w * 100}%`,
                borderRadius: 999,
                bgcolor: i === 0 ? tokens.primarySoft : tokens.border,
              }}
            />
          ))}
        </Box>
      </Box>
    </Box>
  );
}

function PortalPreview({ tokens }: { tokens: Tokens }) {
  return (
    <Box
      sx={{
        height: 180,
        borderRadius: 2,
        bgcolor: tokens.isDark ? "#1A1F2A" : "#F5F7FB",
        border: `1px solid ${tokens.border}`,
        p: 1.5,
        display: "grid",
        gridTemplateColumns: "1.2fr 0.8fr",
        gap: 1,
      }}
    >
      <Box
        sx={{
          borderRadius: 1.5,
          bgcolor: tokens.surface,
          border: `1px solid ${tokens.border}`,
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
        }}
      >
        <Box
          sx={{
            height: 10,
            width: "40%",
            borderRadius: 999,
            bgcolor: tokens.primarySoft,
          }}
        />
        <Box
          sx={{
            flex: 1,
            borderRadius: 1,
            bgcolor: tokens.isDark ? "rgba(244,247,251,0.04)" : "rgba(15,23,42,0.04)",
          }}
        />
      </Box>
      <Stack spacing={1}>
        {["Preview", "Feedback", "Approve"].map((label) => (
          <Box
            key={label}
            sx={{
              flex: 1,
              borderRadius: 1.5,
              bgcolor: tokens.surface,
              border: `1px solid ${tokens.border}`,
              px: 1,
              display: "flex",
              alignItems: "center",
            }}
          >
            <Typography
              variant="caption"
              sx={{ color: tokens.muted, fontWeight: 600 }}
            >
              {label}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

export function HomeLanding() {
  const tokens = useLandingTokens();

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: tokens.bg,
        color: tokens.text,
      }}
    >
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          borderBottom: `1px solid ${tokens.border}`,
          bgcolor: tokens.isDark
            ? "rgba(11,13,17,0.92)"
            : "rgba(255,255,255,0.92)",
          backdropFilter: "blur(10px)",
          color: tokens.text,
        }}
      >
        <Container
          maxWidth="lg"
          sx={{
            py: 1.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            <LogoMark tokens={tokens} />
            <Typography
              variant="subtitle2"
              component="p"
              sx={{ fontWeight: 700, lineHeight: 1.2, color: tokens.text }}
            >
              {APP_NAME}
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Stack
              direction="row"
              spacing={2.5}
              alignItems="center"
              sx={{ display: { xs: "none", md: "flex" } }}
            >
              <MuiLink
                href="#how-it-works"
                underline="none"
                sx={{ fontSize: 14, fontWeight: 500, color: tokens.muted }}
              >
                How it works
              </MuiLink>
              <MuiLink
                href="#platform"
                underline="none"
                sx={{ fontSize: 14, fontWeight: 500, color: tokens.muted }}
              >
                Platform
              </MuiLink>
              <MuiLink
                href={ROUTES.portal}
                underline="none"
                sx={{ fontSize: 14, fontWeight: 500, color: tokens.muted }}
              >
                Client portal
              </MuiLink>
              <Button
                href={ROUTES.dashboard}
                variant="contained"
                size="small"
                sx={{
                  bgcolor: tokens.primary,
                  color: "#fff",
                  "&:hover": {
                    bgcolor: tokens.isDark ? "#3B74E0" : "#1D4ED8",
                  },
                }}
              >
                Open dashboard
              </Button>
            </Stack>
            <ColorModeToggle />
          </Stack>
        </Container>
      </Box>

      <Box component="main">
        <Container maxWidth="lg" sx={{ py: { xs: 6, md: 10 } }}>
          <Box
            sx={{
              display: "grid",
              gap: { xs: 5, md: 6 },
              gridTemplateColumns: { xs: "1fr", md: "1.15fr 0.85fr" },
              alignItems: "center",
              mb: { xs: 8, md: 12 },
            }}
          >
            <Stack spacing={3}>
              <Box
                sx={{
                  alignSelf: "flex-start",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 1,
                  px: 1.5,
                  py: 0.75,
                  borderRadius: 999,
                  bgcolor: tokens.primarySoft,
                  border: `1px solid ${tokens.isDark ? "rgba(74,134,247,0.35)" : "rgba(37,99,235,0.35)"}`,
                }}
              >
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    bgcolor: "primary.main",
                  }}
                />
                <Typography
                  variant="caption"
                  color="primary"
                  sx={{ fontWeight: 700 }}
                >
                  Agency production platform
                </Typography>
              </Box>

              <Typography
                variant="h3"
                component="h1"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  fontSize: { xs: "2.1rem", md: "3rem" },
                  lineHeight: 1.1,
                }}
              >
                Turn client conversations into approved, live websites.
              </Typography>

              <Typography
                color="text.secondary"
                sx={{
                  fontSize: { xs: "1rem", md: "1.125rem" },
                  maxWidth: 540,
                  lineHeight: 1.6,
                }}
              >
                One Material UI console for your team and a dedicated portal for
                your clients—from meeting capture to Elementor-ready drafts,
                approvals, and controlled WordPress publish.
              </Typography>

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <Button
                  href={ROUTES.dashboard}
                  variant="contained"
                  size="large"
                  endIcon={<ArrowForwardRoundedIcon />}
                >
                  Open dashboard
                </Button>
                <Button href={ROUTES.portal} variant="outlined" size="large">
                  Open portal
                </Button>
              </Stack>
            </Stack>

            <DeliveryPipelineCard tokens={tokens} />
          </Box>

          <Box id="how-it-works" sx={{ mb: { xs: 8, md: 12 } }}>
            <Typography
              variant="h4"
              component="h2"
              sx={{
                fontWeight: 800,
                letterSpacing: "-0.02em",
                mb: 4,
                maxWidth: 520,
              }}
            >
              From first meeting to published site.
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 2.5,
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "1fr 1fr",
                  md: "repeat(5, 1fr)",
                },
              }}
            >
              {STEPS.map((step) => (
                <Stack key={step.n} spacing={1}>
                  <Typography
                    variant="caption"
                    color="primary"
                    sx={{ fontWeight: 700 }}
                  >
                    {step.n}
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {step.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {step.body}
                  </Typography>
                </Stack>
              ))}
            </Box>
          </Box>

          <Box id="platform" sx={{ mb: { xs: 8, md: 12 } }}>
            <Typography
              variant="h4"
              component="h2"
              sx={{
                fontWeight: 800,
                letterSpacing: "-0.02em",
                mb: 3,
                maxWidth: 640,
              }}
            >
              Built for end-to-end delivery, not just page building.
            </Typography>

            <FlowDiagram tokens={tokens} />

            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "1fr 1fr",
                  md: "repeat(4, 1fr)",
                },
              }}
            >
              {CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <Box
                    key={item.title}
                    sx={{
                      p: 2.5,
                      height: "100%",
                      borderRadius: 3,
                      bgcolor: "background.paper",
                      border: 1,
                      borderColor: "divider",
                    }}
                  >
                    <Stack spacing={1.5}>
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: 1.5,
                          display: "grid",
                          placeItems: "center",
                          bgcolor: tokens.primarySoft,
                          color: "primary.main",
                        }}
                      >
                        <Icon fontSize="small" />
                      </Box>
                      <Typography
                        variant="subtitle1"
                        component="h3"
                        sx={{ fontWeight: 700 }}
                      >
                        {item.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {item.description}
                      </Typography>
                    </Stack>
                  </Box>
                );
              })}
            </Box>
          </Box>

          <Box
            sx={{
              display: "grid",
              gap: 2.5,
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              mb: { xs: 8, md: 10 },
            }}
          >
            <Box
              sx={{
                p: 2.5,
                borderRadius: 3,
                bgcolor: "background.paper",
                border: 1,
                borderColor: "divider",
              }}
            >
              <DashboardPreview tokens={tokens} />
              <Typography
                variant="caption"
                color="primary"
                sx={{
                  display: "block",
                  mt: 2,
                  mb: 0.75,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                }}
              >
                FOR AGENCY STAFF
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                The Dashboard
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Manage clients, meetings, drafts, QA, and publish authority in
                one console.
              </Typography>
              <Button
                href={ROUTES.dashboard}
                endIcon={<ArrowForwardRoundedIcon />}
                sx={{ px: 0, minWidth: 0 }}
              >
                Open dashboard
              </Button>
            </Box>

            <Box
              sx={{
                p: 2.5,
                borderRadius: 3,
                bgcolor: "background.paper",
                border: 1,
                borderColor: "divider",
              }}
            >
              <PortalPreview tokens={tokens} />
              <Typography
                variant="caption"
                color="primary"
                sx={{
                  display: "block",
                  mt: 2,
                  mb: 0.75,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                }}
              >
                FOR CLIENTS
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                The Client Portal
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Preview exact versions, leave feedback, and approve before
                anything goes live.
              </Typography>
              <Button
                href={ROUTES.portal}
                endIcon={<ArrowForwardRoundedIcon />}
                sx={{ px: 0, minWidth: 0 }}
              >
                Open portal
              </Button>
            </Box>
          </Box>

          <Box
            sx={{
              p: { xs: 3, md: 5 },
              borderRadius: 3,
              bgcolor: tokens.surfaceAlt,
              border: 1,
              borderColor: "divider",
              textAlign: "center",
            }}
          >
            <Typography
              variant="h5"
              component="h2"
              sx={{ fontWeight: 800, mb: 1 }}
            >
              Ready to continue?
            </Typography>
            <Typography
              color="text.secondary"
              sx={{ mb: 3, maxWidth: 520, mx: "auto" }}
            >
              Agency staff sign in through the dashboard. Clients use the portal
              to review previews, share feedback, and approve exact website
              versions.
            </Typography>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              justifyContent="center"
            >
              <Button href={ROUTES.dashboard} variant="contained" size="large">
                Open dashboard
              </Button>
              <Button href={ROUTES.portal} variant="outlined" size="large">
                Open portal
              </Button>
            </Stack>
          </Box>
        </Container>
      </Box>

      <Box
        component="footer"
        sx={{
          borderTop: 1,
          borderColor: "divider",
          py: 2.5,
        }}
      >
        <Container
          maxWidth="lg"
          sx={{
            display: "flex",
            justifyContent: "space-between",
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {APP_NAME}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Agency console and client portal
          </Typography>
        </Container>
      </Box>
    </Box>
  );
}
