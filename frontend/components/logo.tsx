import Link from "next/link";
import { cn } from "@/lib/utils";

/** SENTRIX mark: a shield holding a small threat graph (one cyan node). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <path d="M16 2.5 4.5 7v8.2c0 7.1 4.9 12.6 11.5 14.3 6.6-1.7 11.5-7.2 11.5-14.3V7L16 2.5Z" className="fill-foreground/[0.06] stroke-foreground/70" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10.5 11.5 16 15l5.5-3.5M16 15v7" className="stroke-foreground/70" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <circle cx="10.5" cy="11.5" r="1.8" className="fill-foreground/80" />
      <circle cx="21.5" cy="11.5" r="1.8" className="fill-foreground/80" />
      <circle cx="16" cy="22" r="1.8" className="fill-foreground/80" />
      <circle cx="16" cy="15" r="2.6" className="fill-brand-cyan" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-semibold tracking-tight", className)}>
      SENTR<span className="text-brand-cyan">IX</span>
    </span>
  );
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} aria-label="SENTRIX" className={cn("flex items-center gap-2 rounded-lg", className)}>
      <LogoMark />
      <Wordmark className="text-lg" />
    </Link>
  );
}
