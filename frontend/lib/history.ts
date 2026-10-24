import type { AnalyzeResult } from "./api";

// Browser-only history: masked text and results, never the raw input.
const KEY = "sentrix-history-v1";
const MAX = 50;
export const HISTORY_EVENT = "sentrix-history";

export type HistoryItem = AnalyzeResult;

export function loadHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveToHistory(result: AnalyzeResult): void {
  try {
    const items = [result, ...loadHistory().filter((h) => h.id !== result.id)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* storage full or blocked: history is a convenience only */
  }
}

export function clearHistory(): void {
  try {
    window.localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* ignore */
  }
}
