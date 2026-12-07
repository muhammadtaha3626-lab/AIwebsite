import { Card, CardContent, Grid, Skeleton, Stack } from "@mui/material";

type LoadingSkeletonProps = {
  variant?: "page" | "cards" | "table";
};

export function LoadingSkeleton({ variant = "page" }: LoadingSkeletonProps) {
  if (variant === "cards") {
    return (
      <Grid container spacing={2}>
        {Array.from({ length: 6 }).map((_, index) => (
          <Grid key={index} size={{ xs: 12, sm: 6, md: 4 }}>
            <Card>
              <CardContent>
                <Skeleton width="40%" />
                <Skeleton height={42} sx={{ mt: 1 }} />
                <Skeleton width="60%" />
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    );
  }

  if (variant === "table") {
    return (
      <Stack spacing={1}>
        <Skeleton height={48} />
        <Skeleton height={48} />
        <Skeleton height={48} />
        <Skeleton height={48} />
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <Skeleton height={40} width="30%" />
      <Skeleton height={24} width="55%" />
      <Skeleton height={160} />
    </Stack>
  );
}
