"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { AuthActionState } from "./actions";

export type AuthField = {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  autoComplete?: string;
  helperText?: string;
};

type AuthFormProps = {
  title: string;
  subtitle?: string;
  action: (
    state: AuthActionState,
    formData: FormData,
  ) => Promise<AuthActionState>;
  submitLabel: string;
  fields: AuthField[];
  hiddenFields?: Record<string, string>;
  footer?: React.ReactNode;
};

const initialState: AuthActionState = {};

export function AuthForm({
  title,
  subtitle,
  action,
  submitLabel,
  fields,
  hiddenFields,
  footer,
}: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <Card sx={{ width: "100%", maxWidth: 440 }}>
      <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
        <Box component="form" action={formAction} noValidate>
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="h4" component="h1" gutterBottom>
                {title}
              </Typography>
              {subtitle ? (
                <Typography variant="body2" color="text.secondary">
                  {subtitle}
                </Typography>
              ) : null}
            </Box>

            {state.error ? <Alert severity="error">{state.error}</Alert> : null}
            {state.success ? (
              <Alert severity="success">{state.success}</Alert>
            ) : null}

            {hiddenFields
              ? Object.entries(hiddenFields).map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))
              : null}

            {fields.map((field) => (
              <TextField
                key={field.name}
                id={`auth-${field.name}`}
                name={field.name}
                label={field.label}
                placeholder={field.placeholder}
                type={field.type ?? "text"}
                required={field.required ?? true}
                defaultValue={field.defaultValue}
                helperText={field.helperText}
                fullWidth
                variant="outlined"
                margin="none"
                autoComplete={field.autoComplete ?? field.name}
                slotProps={{
                  inputLabel: {
                    shrink: true,
                  },
                }}
              />
            ))}

            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={pending}
              sx={{ mt: 0.5, py: 1.25 }}
            >
              {pending ? "Please wait…" : submitLabel}
            </Button>

            {footer ? (
              <Stack spacing={1} alignItems="flex-start">
                {footer}
              </Stack>
            ) : null}
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
}

export function AuthFooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <MuiLink component={Link} href={href} underline="hover" variant="body2">
      {children}
    </MuiLink>
  );
}
