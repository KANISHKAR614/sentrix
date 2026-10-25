import type { Metadata } from "next";
import { SafetyPage } from "@/components/site/safety";

export const metadata: Metadata = { title: "Safety tips", description: "Eight simple rules to keep your money safe from scam messages and fake shopping offers." };

export default function Page() {
  return <SafetyPage />;
}
