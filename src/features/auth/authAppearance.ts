/**
 * Auth screen tokens — white/blue (light) and black/blue (dark), aligned with `appTheme`.
 * Prefer theme.palette in components when possible; these are fallbacks for static styles.
 */
export const authAppearance = {
  title: "#2563EB",
  titleHover: "#1D4ED8",
  muted: "#64748B",
  ink: "#0F172A",
  field: "#EFF6FF",
  fieldText: "#64748B",
  fieldHover: "#DBEAFE",
  gradient: "linear-gradient(253deg, #1D4ED8 0%, #2563EB 55%, #3B82F6 100%)",
  gradientDark: "linear-gradient(253deg, #1E3A8A 0%, #2563EB 55%, #4A86F7 100%)",
} as const;
