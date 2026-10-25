import type { Metadata } from "next";
import { HistoryView } from "@/components/app/history-view";

export const metadata: Metadata = { title: "History", description: "Your earlier checks, kept only in this browser (masked)." };

export default function Page() {
  return <HistoryView />;
}
