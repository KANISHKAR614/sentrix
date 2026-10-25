import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { cloneElement } from "react";
import { vi } from "vitest";
import { LangProvider } from "@/components/lang";

/** next/navigation stand-in: the query string lives in this object, router.push updates it and re-renders */
export const nav = { search: "", rerender: () => {} };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/analyze",
  useRouter: () => ({
    push: (url: string) => { nav.search = url.split("?")[1] ?? ""; nav.rerender(); },
    replace: (url: string) => { nav.search = url.split("?")[1] ?? ""; nav.rerender(); },
  }),
}));
// heavy visual parts are not under test here
vi.mock("@/components/analyze/threat-graph", () => ({ ThreatGraph: () => <div data-testid="graph" /> }));
vi.mock("@/components/analyze/report-card", () => ({ ReportCard: () => <div data-testid="report" /> }));

export function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrap = (node: React.ReactElement) => (
    <QueryClientProvider client={client}>
      <LangProvider>{node}</LangProvider>
    </QueryClientProvider>
  );
  const r = render(wrap(ui));
  // a new element (not the same object) so React re-renders the tree with the new query string
  nav.rerender = () => act(() => r.rerender(wrap(cloneElement(ui))));
  return r;
}
