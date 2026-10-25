import { AppShell } from "@/components/shell/app-shell";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
