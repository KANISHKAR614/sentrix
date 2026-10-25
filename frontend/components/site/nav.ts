import { BarChart3, BrainCircuit, History, Info, Languages, ScanSearch, ShieldCheck, ShoppingBag, Workflow, type LucideIcon } from "lucide-react";
import type { TKey } from "@/lib/i18n";

/** Sidebar items, in order. "/analyze" is the message check, "/analyze?mode=shopping" the offer check. */
export const NAV: { href: string; key: TKey; icon: LucideIcon }[] = [
  { href: "/analyze", key: "nav_analyze", icon: ScanSearch },
  { href: "/analyze?mode=shopping", key: "nav_shopping", icon: ShoppingBag },
  { href: "/safety-tips", key: "nav_safety", icon: ShieldCheck },
  { href: "/how-it-works", key: "nav_how", icon: Workflow },
  { href: "/features", key: "nav_features", icon: BrainCircuit },
  { href: "/languages", key: "nav_languages", icon: Languages },
  { href: "/metrics", key: "nav_metrics", icon: BarChart3 },
  { href: "/history", key: "nav_history", icon: History },
  { href: "/about", key: "nav_about", icon: Info },
];
