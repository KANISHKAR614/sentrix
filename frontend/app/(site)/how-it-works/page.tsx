import type { Metadata } from "next";
import { HowPage } from "@/components/site/pages";

export const metadata: Metadata = { title: "How it works", description: "From paste to plain-language result in four steps, and how SENTRIX decides." };

export default function Page() {
  return <HowPage />;
}
