import { SlidingAuthScreen } from "@/features/auth/SlidingAuthScreen";

export default function EntryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <SlidingAuthScreen />
      {children}
    </>
  );
}
