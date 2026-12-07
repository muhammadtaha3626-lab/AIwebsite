import { Card, CardContent, Typography, Stack, Chip } from "@mui/material";

type StatCardProps = {
  label: string;
  value: string;
  helper?: string;
  fixture?: boolean;
};

export function StatCard({
  label,
  value,
  helper,
  fixture = true,
}: StatCardProps) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle2" color="text.secondary">
              {label}
            </Typography>
            {fixture ? (
              <Chip size="small" label="Fixture" variant="outlined" />
            ) : null}
          </Stack>
          <Typography variant="h4" component="p">
            {value}
          </Typography>
          {helper ? (
            <Typography variant="caption" color="text.secondary">
              {helper}
            </Typography>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}
