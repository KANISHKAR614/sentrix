import type { Metadata } from "next";
import { AboutPage } from "@/components/site/pages";

export const metadata: Metadata = { title: "About", description: "A university ML project by Kanishkar S at SRM IST Tiruchirappalli, with privacy points." };

export default function Page() {
  return <AboutPage />;
}
