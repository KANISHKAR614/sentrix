import { redirect } from "next/navigation";

// "Shopping check" is the analyser in shopping mode
export default function Page() {
  redirect("/analyze?mode=shopping");
}
