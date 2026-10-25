import type { Metadata } from "next";
import { MetricsView } from "@/components/app/metrics-view";

export const metadata: Metadata = { title: "Metrics", description: "Every number from the API: model scores measured on the English test set, the Hindi evaluation and the shopping check status." };

export default function Page() {
  return <MetricsView />;
}
