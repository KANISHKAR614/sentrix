"use client";

import type { Core, ElementDefinition, EventObject } from "cytoscape";
import { useReducedMotion } from "framer-motion";
import {
  AlertTriangle, CheckCircle2, ChevronDown, Download, Expand, FileText, Globe, Link2, Maximize2, MessageSquareText, Minimize2,
  Network, ShieldAlert, ShoppingBag, X, ZoomIn, ZoomOut, type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SectionCard } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AnalyzeResult, ShoppingResult } from "@/lib/api";
import { type GKind, type GNode, type GTone, type GraphModel, fullMessageGraph, shoppingGraph, simpleMessageGraph } from "@/lib/graph-model";
import type { TKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// node colours (status colours only for verdict / flags / good signs)
const TONE_HEX: Record<GTone, string> = { danger: "#F43F5E", warning: "#F59E0B", success: "#10B981" };
const KIND_STYLE: Record<GKind, { color: string; size: number; key: TKey; icon: LucideIcon }> = {
  message: { color: "#0891B2", size: 58, key: "node_message", icon: MessageSquareText },
  offer: { color: "#0891B2", size: 58, key: "node_offer", icon: ShoppingBag },
  flag: { color: "#F43F5E", size: 40, key: "node_flag", icon: AlertTriangle },
  good: { color: "#10B981", size: 40, key: "node_good", icon: CheckCircle2 },
  link: { color: "#F97316", size: 44, key: "node_url", icon: Link2 },
  website: { color: "#8B5CF6", size: 42, key: "node_website", icon: Globe },
  verdict: { color: "#64748B", size: 60, key: "node_assessment", icon: ShieldAlert },
  evidence: { color: "#F59E0B", size: 34, key: "node_evidence", icon: AlertTriangle },
  report: { color: "#14B8A6", size: 40, key: "node_report", icon: FileText },
};

// lucide icon outlines (24×24, stroke) as SVG data URIs for the canvas
const ICON_PATHS: Record<GKind, string> = {
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  offer: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  flag: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  good: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  website: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  verdict: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  evidence: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/>',
  report: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
};
const iconUri = (k: GKind) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[k]}</svg>`)}`;

function GraphCtrl({ label, onClick, icon: Icon, pressed }: { label: string; onClick: () => void; icon: LucideIcon; pressed?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon" className="size-9 rounded-lg" onClick={onClick} aria-label={label} aria-pressed={pressed}>
          <Icon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

let fcoseRegistered = false;

const SIMPLE_EDGE_ENDS = new Set<GKind>(["message", "offer", "verdict"]);

/**
 * Simple view: a fixed flow that cannot overlap. Message (left) → one column of links, websites and red flags with
 * their words beside them → verdict (right). On narrow screens the verdict moves under the column.
 */
function flowLayout(model: GraphModel, width: number) {
  const wide = width >= 560;
  const items = model.nodes.filter((n) => !SIMPLE_EDGE_ENDS.has(n.kind));
  const rowH = wide ? 72 : 66;
  const colX = wide ? 190 : 70;
  // narrow: every label sits to the right and the column fits the box at 1:1, so text stays 12px
  const labelW = wide ? Math.max(150, Math.min(260, width - 190 - 230)) : Math.max(120, width - 70 - 22 - 10 - 48 - 8);
  const pos: Record<string, { x: number; y: number }> = {};
  items.forEach((n, i) => (pos[n.id] = { x: colX, y: (wide ? i : i + 1) * rowH }));
  const lastY = Math.max(0, items.length - 1) * rowH;
  const start = model.nodes.find((n) => n.kind === "message" || n.kind === "offer");
  if (start) pos[start.id] = wide ? { x: 0, y: lastY / 2 } : { x: 0, y: 0 };
  if (pos.verdict === undefined) pos.verdict = wide ? { x: colX + 44 + labelW + 60, y: lastY / 2 } : { x: 0, y: (items.length + 1) * rowH };
  const height = wide ? Math.max(260, lastY + 150) : (items.length + 2) * rowH + 70;
  return { pos, labelW, height, wide, sideIds: new Set(wide ? items.map((n) => n.id) : model.nodes.map((n) => n.id)) };
}

/**
 * Threat graph. Simple view by default (message → plain red flags → verdict, links with their website),
 * "Show full graph" for every node of the API graph. Force layout (fcose) that keeps labels apart; edge words only on
 * hover/tap; click a node for a plain explanation in the side panel.
 */
export function ThreatGraph({ r, shop }: { r?: AnalyzeResult; shop?: ShoppingResult }) {
  const { t, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const reduce = useReducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [full, setFull] = useState(false);
  const [detailed, setDetailed] = useState(false);
  const [selected, setSelected] = useState<GNode | null>(null);
  const [hidden, setHidden] = useState<Set<GKind>>(new Set());
  const [boxW, setBoxW] = useState(0);
  const [simpleH, setSimpleH] = useState(320);
  const simpleView = !!shop || !detailed;

  // re-layout when the canvas width changes (rotation, side panel, full screen)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW((w) => (Math.abs(w - el.clientWidth) > 40 ? el.clientWidth : w)));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const model: GraphModel = useMemo(() => {
    if (shop) return shoppingGraph(t, shop);
    if (!r) return { nodes: [], edges: [] };
    return detailed ? fullMessageGraph(t, r) : simpleMessageGraph(t, r);
  }, [t, r, shop, detailed]);

  // (re)build when the model, language or theme changes
  useEffect(() => {
    let cancelled = false;
    let cy: Core | null = null;
    (async () => {
      const cytoscape = (await import("cytoscape")).default;
      if (!fcoseRegistered) {
        const fcose = (await import("cytoscape-fcose")).default;
        cytoscape.use(fcose);
        fcoseRegistered = true;
      }
      if (cancelled || !boxRef.current || !boxW) return;
      const dark = resolvedTheme !== "light";
      const font = getComputedStyle(document.body).fontFamily;
      const narrow = boxW < 520;
      const flow = simpleView ? flowLayout(model, boxW) : null;
      if (flow) setSimpleH(flow.height);
      const elements: ElementDefinition[] = [
        ...model.nodes.map((n) => {
          const st = KIND_STYLE[n.kind];
          return {
            group: "nodes" as const,
            data: { id: n.id, kind: n.kind, label: n.label, color: n.tone ? TONE_HEX[n.tone] : st.color, size: st.size * (narrow ? 0.85 : 1), icon: iconUri(n.kind) },
            position: flow?.pos[n.id],
            classes: [flow?.sideIds.has(n.id) ? "side-label" : "", n.kind === "link" || n.kind === "website" ? "address" : ""].join(" ").trim() || undefined,
          };
        }),
        ...model.edges.map((e) => ({ group: "edges" as const, data: { id: e.id, source: e.source, target: e.target, label: e.label } })),
      ];
      cy = cytoscape({
        container: boxRef.current,
        elements,
        minZoom: 0.25,
        maxZoom: 3,
        wheelSensitivity: 0.3,
        style: [
          {
            selector: "node",
            style: {
              "background-color": "data(color)",
              "background-image": "data(icon)",
              "background-width": "50%",
              "background-height": "50%",
              width: "data(size)",
              height: "data(size)",
              label: "data(label)",
              color: dark ? "#E8EEF7" : "#0F172A",
              // 13px so the text is still ≥ 12px when a phone-width graph is fitted at ~0.92
              "font-size": 13,
              "font-family": font,
              "text-valign": "bottom",
              "text-margin-y": 6,
              "text-wrap": "wrap",
              "text-max-width": narrow ? "110px" : "150px",
              "text-background-color": dark ? "#0C1322" : "#FFFFFF",
              "text-background-opacity": 0.92,
              "text-background-padding": "3px",
              "text-background-shape": "roundrectangle",
              "min-zoomed-font-size": 8,
              "border-width": 3,
              "border-color": dark ? "#070B14" : "#FFFFFF",
              "z-index-compare": "manual",
              "z-index": 10,
            },
          },
          { selector: 'node[kind = "verdict"], node[kind = "message"], node[kind = "offer"]', style: { "font-weight": 600 } },
          {
            selector: "node.side-label",
            style: { "text-halign": "right", "text-valign": "center", "text-margin-x": 10, "text-margin-y": 0, "text-max-width": `${flow?.labelW ?? 200}px` },
          },
          // web addresses have no spaces: let only them break anywhere
          { selector: "node.address", style: { "text-overflow-wrap": "anywhere" } as never },
          { selector: "node:selected", style: { "border-color": "#22D3EE", "border-width": 4 } },
          {
            selector: "edge",
            style: {
              width: 1.25,
              "curve-style": "unbundled-bezier",
              "control-point-distances": [18],
              "control-point-weights": [0.5],
              "line-color": dark ? "rgba(148,163,184,0.35)" : "rgba(100,116,139,0.45)",
              "target-arrow-color": dark ? "rgba(148,163,184,0.6)" : "rgba(100,116,139,0.7)",
              "target-arrow-shape": "triangle",
              "arrow-scale": 0.8,
              label: "",
              "font-size": 12,
              "font-family": font,
              color: dark ? "#94A3B8" : "#475569",
              "text-background-color": dark ? "#0C1322" : "#FFFFFF",
              "text-background-opacity": 1,
              "text-background-padding": "2px",
              "z-index-compare": "manual",
              "z-index": 1,
            },
          },
          { selector: "edge.show-label", style: { label: "data(label)", "line-color": "#22D3EE", "target-arrow-color": "#22D3EE", width: 2 } },
          { selector: ".hidden", style: { display: "none" } },
        ],
        layout: flow ? { name: "preset", fit: true, padding: 24 } : {
          name: "fcose",
          quality: "proof",
          randomize: true,
          animate: !reduce,
          animationDuration: 250,
          fit: true,
          padding: 28,
          nodeDimensionsIncludeLabels: true,
          nodeRepulsion: () => 12000,
          idealEdgeLength: () => (narrow ? 90 : 120),
          nodeSeparation: 90,
          gravity: 0.3,
          numIter: 4000,
          tile: true,
        } as never,
      });
      const hover = (on: boolean) => (evt: EventObject) => {
        evt.target.toggleClass("show-label", on);
        evt.target.connectedEdges?.().toggleClass("show-label", on);
      };
      cy.on("mouseover", "edge, node", hover(true));
      cy.on("mouseout", "edge, node", hover(false));
      cy.on("tap", "edge", (evt) => evt.target.toggleClass("show-label"));
      cy.on("tap", "node", (evt) => {
        cy?.edges().removeClass("show-label");
        evt.target.connectedEdges().addClass("show-label");
        setSelected(model.nodes.find((n) => n.id === evt.target.id()) ?? null);
      });
      cy.on("tap", (evt) => {
        if (evt.target === cy) {
          setSelected(null);
          cy?.edges().removeClass("show-label");
        }
      });
      // never blow a small graph up beyond 1:1 (text stays at its real size)
      if (cy.zoom() > 1) {
        cy.zoom(1);
        cy.center();
      }
      cyRef.current = cy;
      // for automated layout checks (label overlap); read-only use
      (boxRef.current as HTMLDivElement & { __cy?: Core }).__cy = cy;
      setSelected(null);
    })();
    return () => {
      cancelled = true;
      cy?.destroy();
      cyRef.current = null;
    };
  }, [model, resolvedTheme, reduce, lang, boxW, simpleView]);

  // the simple view's canvas height follows its rows: refit after the box has its new size
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.resize();
    cy.fit(undefined, 24);
    if (cy.zoom() > 1) {
      cy.zoom(1);
      cy.center();
    }
  }, [simpleH]);

  // node-type filter
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().forEach((n) => {
      n.toggleClass("hidden", hidden.has(n.data("kind")));
    });
  }, [hidden, model]);

  useEffect(() => {
    const onChange = () => {
      setFull(document.fullscreenElement === wrapRef.current);
      setTimeout(() => {
        cyRef.current?.resize();
        cyRef.current?.fit(undefined, 28);
      }, 60);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const zoom = useCallback((f: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ zoom: { level: cy.zoom() * f, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } } } as never, { duration: reduce ? 0 : 150 });
  }, [reduce]);
  const fit = useCallback(() => cyRef.current?.animate({ fit: { eles: cyRef.current.elements(), padding: 28 } } as never, { duration: reduce ? 0 : 200 }), [reduce]);
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrapRef.current?.requestFullscreen();
    } catch {
      /* fullscreen not allowed */
    }
  };
  const exportPng = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const uri = cy.png({ full: true, scale: 2, bg: resolvedTheme === "light" ? "#FFFFFF" : "#070B14" });
    const a = document.createElement("a");
    a.href = uri;
    a.download = "sentrix-threat-graph.png";
    a.click();
  };

  const kinds = [...new Set(model.nodes.map((n) => n.kind))];
  return (
    <SectionCard
      title={t("graph_title")}
      subtitle={t("graph_sub")}
      icon={Network}
      action={
        <div className="flex flex-wrap gap-1.5">
          <GraphCtrl label={t("graph_zoom_in")} onClick={() => zoom(1.25)} icon={ZoomIn} />
          <GraphCtrl label={t("graph_zoom_out")} onClick={() => zoom(0.8)} icon={ZoomOut} />
          <GraphCtrl label={t("graph_fit")} onClick={fit} icon={Expand} />
          <GraphCtrl label={t("graph_export")} onClick={exportPng} icon={Download} />
          <GraphCtrl label={full ? t("graph_exit_fullscreen") : t("graph_fullscreen")} onClick={toggleFull} icon={full ? Minimize2 : Maximize2} />
        </div>
      }
    >
      <div ref={wrapRef} className={cn("flex flex-col gap-3 bg-card", full && "h-full p-4")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">{t("graph_filter")}</legend>
            {kinds.map((k) => {
              const on = !hidden.has(k);
              const st = KIND_STYLE[k];
              const Icon = st.icon;
              return (
                <button key={k} type="button" aria-pressed={on}
                  onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                  className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-opacity", on ? "bg-background" : "opacity-45 line-through")}>
                  <span className="grid size-4 place-items-center rounded-full" style={{ background: st.color }} aria-hidden>
                    <Icon className="size-2.5 text-white" />
                  </span>
                  {t(st.key)}
                </button>
              );
            })}
          </fieldset>
          {r && !shop && (
            <button type="button" aria-pressed={detailed} onClick={() => { setDetailed((d) => !d); setHidden(new Set()); }}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-muted">
              <Network className="size-3.5" aria-hidden /> {t(detailed ? "graph_simple" : "graph_full")}
            </button>
          )}
        </div>
        <div className="@container">
        <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_17rem]">
          <div ref={boxRef} role="img" data-testid="graph-canvas"
            aria-label={`${t("graph_title")}: ${model.nodes.map((n) => n.label).join(", ")}`}
            style={full ? undefined : { height: simpleView ? simpleH : 460 }}
            className={cn("w-full rounded-xl border bg-background/60", full && "h-[calc(100vh-150px)]")} />
          <aside className="rounded-xl border bg-muted/40 p-4 text-sm" aria-live="polite">
            {selected ? (
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t(KIND_STYLE[selected.kind].key)}</div>
                  <Button variant="ghost" size="icon" className="size-7 shrink-0" onClick={() => setSelected(null)} aria-label={t("clear")}>
                    <X className="size-4" />
                  </Button>
                </div>
                <p className="mt-1 break-words text-base font-medium">{selected.label}</p>
                {selected.plain && selected.plain !== selected.label && <p className="mt-2 break-words text-muted-foreground">{selected.plain}</p>}
                {selected.tech && selected.tech !== selected.plain && (
                  <details className="group mt-3">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground">
                      {t("simple_tech")} <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <p className="mt-2 break-words font-mono text-xs text-muted-foreground">{selected.tech}</p>
                  </details>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground">{t("graph_click_hint")}</p>
            )}
          </aside>
        </div>
        </div>
      </div>
    </SectionCard>
  );
}
