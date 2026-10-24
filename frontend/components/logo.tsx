import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id="sx-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1a3a6b" />
          <stop offset="1" stopColor="#0e7490" />
        </linearGradient>
      </defs>
      <path d="M32 4 8 13v17c0 15 10.3 26.6 24 30 13.7-3.4 24-15 24-30V13L32 4z" fill="url(#sx-g)" />
      <circle cx="32" cy="30" r="5" fill="#22d3ee" />
      <circle cx="20" cy="22" r="3" fill="#fff" />
      <circle cx="44" cy="22" r="3" fill="#fff" />
      <circle cx="32" cy="46" r="3" fill="#fff" />
      <path d="M20 22 32 30 44 22M32 30v16" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 rounded-lg font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-lg">
        SENTR<span className="text-brand-cyan">IX</span>
      </span>
    </Link>
  );
}
