"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useActionState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PersonOutlinedIcon from "@mui/icons-material/PersonOutlined";
import {
  Alert,
  Box,
  Button,
  InputAdornment,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
  useColorScheme,
} from "@mui/material";
import type { SvgIconComponent } from "@mui/icons-material";
import { ColorModeToggle } from "@/components/shell/ShellActions";
import { isSupabaseConfigured } from "@/config/env";
import { authAppearance } from "./authAppearance";
import { loginAction, registerSignupRequestAction } from "./actions";
import type { AuthActionState } from "./actions";

const split = "@media (min-width: 800px)";

function useResolvedDark() {
  const { mode, systemMode } = useColorScheme();
  const resolved = mode === "system" ? systemMode : mode;
  return resolved === "dark";
}

type FieldConfig = {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  autoComplete: string;
  placeholder: string;
  icon: SvgIconComponent;
  value?: string;
  onChange?: (value: string) => void;
  helperText?: string;
};

function AuthField({ id, field }: { id: string; field: FieldConfig }) {
  const isDark = useResolvedDark();
  const Icon = field.icon;
  const controlled = field.value !== undefined;
  const fieldBg = isDark ? "rgba(74,134,247,0.12)" : authAppearance.field;
  const fieldHover = isDark ? "rgba(74,134,247,0.18)" : authAppearance.fieldHover;
  const focusRing = isDark ? "#4A86F7" : authAppearance.title;

  return (
    <TextField
      id={id}
      name={field.name}
      hiddenLabel
      placeholder={field.placeholder}
      type={field.type ?? "text"}
      required={field.required ?? true}
      autoComplete={field.autoComplete}
      fullWidth
      variant="filled"
      helperText={field.helperText}
      value={controlled ? field.value : undefined}
      defaultValue={controlled ? undefined : ""}
      onChange={
        controlled && field.onChange
          ? (event) => field.onChange?.(event.target.value)
          : undefined
      }
      slotProps={{
        htmlInput: { "aria-label": field.label },
        input: {
          disableUnderline: true,
          startAdornment: (
            <InputAdornment position="start">
              <Icon sx={{ color: "text.secondary", fontSize: 18 }} />
            </InputAdornment>
          ),
        },
      }}
      sx={{
        "& .MuiFilledInput-root": {
          backgroundColor: fieldBg,
          borderRadius: "4px",
          color: "text.primary",
          fontWeight: 700,
          fontSize: "0.85rem",
          "&:hover": { backgroundColor: fieldHover },
          "&.Mui-focused": {
            backgroundColor: fieldBg,
            boxShadow: `inset 0 0 0 1px ${focusRing}`,
          },
        },
        "& .MuiFilledInput-input": {
          py: 1.75,
          "&::placeholder": { color: "text.secondary", opacity: 1 },
        },
        "& .MuiFormHelperText-root": { textAlign: "left" },
      }}
    />
  );
}

function SubmitButton({
  pending,
  children,
}: {
  pending: boolean;
  children: string;
}) {
  return (
    <Button
      type="submit"
      variant="contained"
      color="primary"
      disabled={pending}
      sx={{
        mt: 1,
        px: 5,
        py: 1.35,
        width: "70%",
        maxWidth: 260,
        borderRadius: "999px",
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
      }}
    >
      {pending ? "Please wait…" : children}
    </Button>
  );
}

function Pane({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const isDark = useResolvedDark();
  return (
    <Box
      component="section"
      aria-hidden={active ? undefined : true}
      inert={active ? undefined : true}
      sx={{
        display: active ? "flex" : "none",
        width: "100%",
        minHeight: "auto",
        flex: "1 1 auto",
        alignItems: "center",
        justifyContent: "center",
        overflowY: "auto",
        px: 3,
        py: 5,
        [split]: {
          display: "flex",
          width: "50%",
          minHeight: "100dvh",
          flex: "0 0 50%",
          px: 5,
          py: 4,
        },
        bgcolor: isDark ? "#12151C" : "#FFFFFF",
        color: isDark ? "#F4F7FB" : "#0F172A",
      }}
    >
      <Box sx={{ width: "100%", maxWidth: 380, textAlign: "center" }}>
        {children}
      </Box>
    </Box>
  );
}

function Status({ state }: { state: AuthActionState }) {
  if (!state.error && !state.success) return null;
  return (
    <Stack spacing={1} sx={{ textAlign: "left", mb: 1 }}>
      {state.error ? <Alert severity="error">{state.error}</Alert> : null}
      {state.success ? <Alert severity="success">{state.success}</Alert> : null}
    </Stack>
  );
}

export function SlidingAuthScreen() {
  const pathname = usePathname();
  const isSignUp = pathname === "/register";
  const configured = isSupabaseConfigured();
  const isDark = useResolvedDark();
  const [nextPath, setNextPath] = useState("/dashboard");
  const [signupEmail, setSignupEmail] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSearch(window.location.search);
    setNextPath(params.get("next") || "/dashboard");
    setSignupEmail(params.get("email") ?? "");
  }, [pathname]);

  const [loginState, loginFormAction, loginPending] = useActionState(
    loginAction,
    {},
  );
  const [registerState, registerFormAction, registerPending] = useActionState(
    registerSignupRequestAction,
    {},
  );

  const signInHref = `/login${search}`;
  const signUpHref = `/register${search}`;

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        [split]: { flexDirection: "row" },
        position: "relative",
        overflow: "hidden",
        bgcolor: isDark ? "#0B0D11" : "#FFFFFF",
        color: isDark ? "#F4F7FB" : "#0F172A",
      }}
    >
      <Box
        sx={{
          position: "absolute",
          top: 12,
          right: 12,
          zIndex: 3,
        }}
      >
        <ColorModeToggle />
      </Box>

      <Pane active={!isSignUp}>
        <Box component="form" action={loginFormAction} noValidate>
          <Stack spacing={1.75} alignItems="center">
            <Box>
              <Typography
                variant="h4"
                component="h1"
                color="primary"
                sx={{ fontWeight: 700, mb: 1 }}
              >
                Sign in to Your Account
              </Typography>
              <Typography color="text.secondary" sx={{ fontSize: "0.9rem" }}>
                Use your email account
              </Typography>
            </Box>
            {!configured ? (
              <Alert severity="warning" sx={{ width: "100%", textAlign: "left" }}>
                Supabase is <strong>not_configured</strong>. Auth actions will
                fail until environment variables are set.
              </Alert>
            ) : null}
            <Status state={loginState} />
            <input type="hidden" name="next" value={nextPath} />
            <AuthField
              id="signin-email"
              field={{
                name: "email",
                label: "Email",
                type: "email",
                autoComplete: "email",
                placeholder: "Email",
                icon: EmailOutlinedIcon,
              }}
            />
            <AuthField
              id="signin-password"
              field={{
                name: "password",
                label: "Password",
                type: "password",
                autoComplete: "current-password",
                placeholder: "Password",
                icon: LockOutlinedIcon,
              }}
            />
            <MuiLink
              component={Link}
              href="/forgot-password"
              underline="hover"
              color="text.primary"
              sx={{ fontSize: "0.9rem" }}
            >
              Forgot your password?
            </MuiLink>
            <SubmitButton pending={loginPending}>Sign in</SubmitButton>
          </Stack>
        </Box>
      </Pane>

      <Pane active={isSignUp}>
        <Box component="form" action={registerFormAction} noValidate>
          <Stack spacing={1.75} alignItems="center">
            <Box>
              <Typography
                variant="h4"
                component="h1"
                color="primary"
                sx={{ fontWeight: 700, mb: 1 }}
              >
                Create Account
              </Typography>
              <Typography color="text.secondary" sx={{ fontSize: "0.9rem" }}>
                Request access — agency staff will verify before activation
              </Typography>
            </Box>
            {!configured ? (
              <Alert severity="warning" sx={{ width: "100%", textAlign: "left" }}>
                Supabase is <strong>not_configured</strong>. Signup requests
                require a live project and service-role key on the server.
              </Alert>
            ) : null}
            <Status state={registerState} />
            <AuthField
              id="signup-name"
              field={{
                name: "fullName",
                label: "Full name",
                required: false,
                autoComplete: "name",
                placeholder: "Name",
                icon: PersonOutlinedIcon,
              }}
            />
            <AuthField
              id="signup-email"
              field={{
                name: "email",
                label: "Email",
                type: "email",
                autoComplete: "email",
                placeholder: "Email",
                icon: EmailOutlinedIcon,
                value: signupEmail,
                onChange: setSignupEmail,
              }}
            />
            <AuthField
              id="signup-password"
              field={{
                name: "password",
                label: "Password",
                type: "password",
                autoComplete: "new-password",
                placeholder: "Password",
                icon: LockOutlinedIcon,
                helperText: "Use at least 8 characters.",
              }}
            />
            <SubmitButton pending={registerPending}>Sign up</SubmitButton>
          </Stack>
        </Box>
      </Pane>

      <Box
        sx={{
          position: "relative",
          width: "100%",
          minHeight: 280,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          px: 4,
          py: 6,
          textAlign: "center",
          color: "#fff",
          background: isDark
            ? authAppearance.gradientDark
            : authAppearance.gradient,
          zIndex: 2,
          [split]: {
            position: "absolute",
            top: 0,
            bottom: 0,
            left: isSignUp ? 0 : "50%",
            width: "50%",
            minHeight: "100%",
            px: 6,
            py: 4,
            transition: "left 0.7s ease-in-out",
          },
        }}
      >
        <Stack
          key={isSignUp ? "welcome" : "hello"}
          spacing={2.5}
          alignItems="center"
          sx={{
            maxWidth: 320,
            "@keyframes authPaneIn": {
              from: { opacity: 0, transform: "translateY(10px)" },
              to: { opacity: 1, transform: "none" },
            },
            animation: "authPaneIn 0.45s ease",
          }}
        >
          <Typography
            variant="h3"
            component="h2"
            sx={{
              fontWeight: 700,
              fontSize: "2rem",
              [split]: { fontSize: "2.5rem" },
            }}
          >
            {isSignUp ? "Welcome Back!" : "Hello, Friend!"}
          </Typography>
          <Typography sx={{ fontSize: "0.95rem", lineHeight: 1.6, maxWidth: 260 }}>
            {isSignUp
              ? "To keep connected with us please login with your personal info"
              : "Enter your personal details and start your journey with us"}
          </Typography>
          <Button
            component={Link}
            href={isSignUp ? signInHref : signUpHref}
            variant="outlined"
            sx={{
              mt: 1,
              px: 5,
              py: 1.2,
              borderRadius: "999px",
              borderWidth: 2,
              borderColor: "#fff",
              color: "#fff",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              "&:hover": {
                borderWidth: 2,
                borderColor: "#fff",
                bgcolor: "rgba(0,0,0,0.12)",
              },
            }}
          >
            {isSignUp ? "Sign in" : "Sign up"}
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}
