import { Card, CardContent, CardHeader, Divider } from "@mui/material";
import type { ReactNode } from "react";

type SectionCardProps = {
  title: string;
  subheader?: string;
  action?: ReactNode;
  children: ReactNode;
};

export function SectionCard({
  title,
  subheader,
  action,
  children,
}: SectionCardProps) {
  return (
    <Card>
      <CardHeader title={title} subheader={subheader} action={action} />
      <Divider />
      <CardContent>{children}</CardContent>
    </Card>
  );
}
