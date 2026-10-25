import type { Metadata } from "next";
import { FeaturesPage } from "@/components/site/pages";

export const metadata: Metadata = { title: "Features", description: "What SENTRIX does: detect scams, explain them in plain words, map the threat graph, six languages and a shopping-offer check." };

export default function Page() {
  return <FeaturesPage />;
}
