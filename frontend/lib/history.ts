import type { AnalyzeResult, ShoppingResult } from "./api";

// Browser-only history: masked text and results, never the raw input.
const KEY = "sentrix-history-v1";
const MAX = 50;
export const HISTORY_EVENT = "sentrix-history";

/** A message / link result (items saved before modes existed have no `mode`). */
export type MessageHistoryItem = AnalyzeResult & { mode?: "message" };
/** A Shopping Scam Check result; the offer text is masked by the server. */
export interface ShoppingHistoryItem {
  mode: "shopping";
  id: string;
  created_at: string;
  masked_text: string;
  result: ShoppingResult;
}
export type HistoryItem = MessageHistoryItem | ShoppingHistoryItem;

export const isShoppingItem = (h: HistoryItem): h is ShoppingHistoryItem => h.mode === "shopping";

export function shoppingItem(result: ShoppingResult): ShoppingHistoryItem {
  return {
    mode: "shopping",
    id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    created_at: new Date().toISOString().slice(0, 19),
    masked_text: result.masked_text ?? "",
    result,
  };
}

export function loadHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveToHistory(item: HistoryItem): void {
  try {
    const items = [item, ...loadHistory().filter((h) => h.id !== item.id)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* storage full or blocked: history is a convenience only */
  }
}

export function removeFromHistory(id: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(loadHistory().filter((h) => h.id !== id)));
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* ignore */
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

// hand-off from /history to /analyze (one item, read once)
const OPEN_KEY = "sentrix-open-result";

export function openInAnalyze(item: HistoryItem): string {
  try {
    window.sessionStorage.setItem(OPEN_KEY, JSON.stringify(item));
  } catch {
    /* ignore */
  }
  return isShoppingItem(item) ? "/analyze?mode=shopping" : "/analyze";
}

export function peekOpenItem(): HistoryItem | null {
  try {
    const raw = window.sessionStorage.getItem(OPEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearOpenItem(): void {
  try {
    window.sessionStorage.removeItem(OPEN_KEY);
  } catch {
    /* ignore */
  }
}
