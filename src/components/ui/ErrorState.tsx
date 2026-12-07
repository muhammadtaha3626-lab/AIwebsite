import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import { Box, Button, Stack, Typography } from "@mui/material";

type ErrorStateProps = {
  title?: string;
  description?: string;
  onRetry?: () => void;
};

export function ErrorState({
  title = "Something went wrong",
  description = "The UI could not load this view. Retry or return later.",
  onRetry,
}: ErrorStateProps) {
  return (
    <Box
      role="alert"
      sx={{
        py: 8,
        px: 3,
        textAlign: "center",
        border: 1,
        borderColor: "error.light",
        borderRadius: 2,
        bgcolor: "background.paper",
      }}
    >
      <Stack spacing={1.5} alignItems="center">
        <ErrorOutlineIcon color="error" sx={{ fontSize: 40 }} />
        <Typography variant="h6">{title}</Typography>
        <Typography variant="body2" color="text.secondary" maxWidth={420}>
          {description}
        </Typography>
        {onRetry ? (
          <Button variant="outlined" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </Stack>
    </Box>
  );
}
