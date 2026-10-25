import type { Metadata } from "next";
import { LanguagesPage } from "@/components/site/pages";

export const metadata: Metadata = { title: "Languages", description: "English, Tamil, Kannada, Hindi, Malayalam and Telugu — what works in each language and what has been measured." };

export default function Page() {
  return <LanguagesPage />;
}
