import { Alert } from "@mui/material";
import { FIXTURE_BANNER } from "@/features/dashboard/fixtures";

export function FixtureBanner() {
  return (
    <Alert severity="info" sx={{ mb: 3 }}>
      {FIXTURE_BANNER}
    </Alert>
  );
}
