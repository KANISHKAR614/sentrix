import type { Metadata } from "next";
import { AnalyzeView } from "@/components/app/analyze-view";

export const metadata: Metadata = { title: "Analyze" };

export default function Page() {
  return <AnalyzeView />;
}
