import type { Metadata } from "next";
import { AnalyzeView } from "@/components/app/analyze-view";

export const metadata: Metadata = { title: "Analyze", description: "Check an SMS, e-mail, WhatsApp text, link, file or screenshot — or a shopping offer — and get a plain-language answer." };

export default function Page() {
  return <AnalyzeView />;
}
