import { Alert, Box, Container, Stack } from "@mui/material";

type AuthPageShellProps = {
  children: React.ReactNode;
  configured: boolean;
  notConfiguredMessage: React.ReactNode;
};

export function AuthPageShell({
  children,
  configured,
  notConfiguredMessage,
}: AuthPageShellProps) {
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        bgcolor: "background.default",
        py: { xs: 4, sm: 6 },
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={2} alignItems="center">
          {!configured ? (
            <Alert severity="warning" sx={{ width: "100%", maxWidth: 440 }}>
              {notConfiguredMessage}
            </Alert>
          ) : null}
          {children}
        </Stack>
      </Container>
    </Box>
  );
}
