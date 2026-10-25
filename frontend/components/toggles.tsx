"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useLang();
  return (
    <Button
      variant="outline"
      size="icon"
      className={cn("size-9 rounded-full", className)}
      aria-label={t("toggle_theme")}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </Button>
  );
}
