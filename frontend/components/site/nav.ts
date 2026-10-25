import type { TKey } from "@/lib/i18n";

export const NAV: { href: string; key: TKey }[] = [
  { href: "/analyze", key: "nav_analyze" },
  { href: "/analyze?mode=shopping", key: "nav_shopping" },
  { href: "/features", key: "nav_features" },
  { href: "/how-it-works", key: "nav_how" },
  { href: "/metrics", key: "nav_metrics" },
  { href: "/history", key: "nav_history" },
  { href: "/about", key: "nav_about" },
];
