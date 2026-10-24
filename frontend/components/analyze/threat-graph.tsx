"use client";

import type { Core, ElementDefinition } from "cytoscape";
import { Expand, Maximize2, Minimize2, Network, X, ZoomIn, ZoomOut } from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { SectionCard } from "@/components/app/common";
import { useLang } from "@/components/lang";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AnalyzeResult, GraphNode, NodeType } from "@/lib/api";
import type { TKey } from "@/lib/i18n";
import { edgeText, nodeText } from "@/lib/render";
import { cn } from "@/lib/utils";

const VERDICT_HEX = { scam: "#e34948", suspicious: "#eda100", safe: "#1baf7a" };

export const NODE_STYLE: Record<NodeType, { color: string; shape: string; size: number; key: TKey; legendShape: string }> = {
  message: { color: "#2a78d6", shape: "round-rectangle", size: 46, key: "node_message", legendShape: "rounded-md" },
  url: { color: "#eb6834", shape: "diamond", size: 40, key: "node_url", legendShape: "rotate-45 rounded-[2px] scale-75" },
  domain: { color: "#6250d6", shape: "hexagon", size: 38, key: "node_domain", legendShape: "[clip-path:polygon(25%_5%,75%_5%,100%_50%,75%_95%,25%_95%,0_50%)]" },
  evidence: { color: "#b7791f", shape: "ellipse", size: 28, key: "node_evidence", legendShape: "rounded-full" },
  assessment: { color: "#1a3a6b", shape: "octagon", size: 50, key: "node_assessment", legendShape: "[clip-path:polygon(30%_0,70%_0,100%_30%,100%_70%,70%_100%,30%_100%,0_70%,0_30%)]" },
  report: { color: "#0e9384", shape: "round-tag", size: 40, key: "node_report", legendShape: "rounded-sm" },
};
const TYPES = Object.keys(NODE_STYLE) as NodeType[];

const truncate = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function GraphCtrl({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: typeof ZoomIn }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon" className="size-8 rounded-lg" onClick={onClick} aria-label={label}>
          <Icon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ThreatGraph({ r }: { r: AnalyzeResult }) {
  const { t, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [hidden, setHidden] = useState<Set<NodeType>>(new Set());
  const [full, setFull] = useState(false);
  const [ready, setReady] = useState(0);

  // build / rebuild the graph when the result changes
  useEffect(() => {
    let cancelled = false;
    let cy: Core | null = null;
    (async () => {
      const cytoscape = (await import("cytoscape")).default;
      if (cancelled || !boxRef.current) return;
      const elements: ElementDefinition[] = [
        ...r.graph.nodes.map((n) => ({
          group: "nodes" as const,
          data: {
            id: n.id,
            type: n.type,
            label: truncate(n.label_en), // replaced with the current language by the label effect below
            color: n.type === "assessment" ? VERDICT_HEX[r.verdict] : NODE_STYLE[n.type].color,
            shape: NODE_STYLE[n.type].shape,
            size: NODE_STYLE[n.type].size,
          },
        })),
        ...r.graph.edges.map((e, i) => ({
          group: "edges" as const,
          data: { id: `e${i}`, source: e.source, target: e.target, label: e.label_en },
        })),
      ];
      cy = cytoscape({
        container: boxRef.current,
        elements,
        minZoom: 0.3,
        maxZoom: 3,
        layout: { name: "cose", animate: false, padding: 24, nodeRepulsion: () => 9000, idealEdgeLength: () => 90, randomize: false },
        style: [
          {
            selector: "node",
            style: {
              "background-color": "data(color)",
              shape: "data(shape)" as never,
              width: "data(size)",
              height: "data(size)",
              label: "data(label)",
              "font-size": 11,
              "font-family": getComputedStyle(document.body).fontFamily,
              "text-valign": "bottom",
              "text-margin-y": 6,
              "text-wrap": "wrap",
              "text-max-width": "130px",
              "border-width": 2,
              "border-color": "#ffffff",
            },
          },
          { selector: "node:selected", style: { "border-width": 4, "border-color": "#22d3ee" } },
          {
            selector: "edge",
            style: {
              width: 1.5,
              "curve-style": "bezier",
              "target-arrow-shape": "triangle",
              "arrow-scale": 0.9,
              label: "data(label)",
              "font-size": 9,
              "text-rotation": "autorotate",
              "text-background-opacity": 1,
              "text-background-padding": "2px",
            },
          },
          { selector: ".hidden", style: { display: "none" } },
        ],
      });
      cy.on("tap", "node", (evt) => {
        const id = evt.target.id();
        setSelected(r.graph.nodes.find((n) => n.id === id) ?? null);
      });
      cy.on("tap", (evt) => {
        if (evt.target === cy) setSelected(null);
      });
      cyRef.current = cy;
      setSelected(null);
      setReady((x) => x + 1);
    })();
    return () => {
      cancelled = true;
      cy?.destroy();
      cyRef.current = null;
    };
  }, [r]);

  // labels follow the language; colours follow the theme
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const dark = resolvedTheme === "dark";
    cy.batch(() => {
      for (const n of r.graph.nodes) cy.getElementById(n.id).data("label", truncate(nodeText(t, r, n).label));
      r.graph.edges.forEach((e, i) => cy.getElementById(`e${i}`).data("label", edgeText(t, r, e)));
      cy.style()
        .selector("node").style({ color: dark ? "#e6edf7" : "#0d1b33", "border-color": dark ? "#0f1b2e" : "#ffffff" })
        .selector("edge").style({
          "line-color": dark ? "#3b4d6b" : "#b8c3d6",
          "target-arrow-color": dark ? "#3b4d6b" : "#b8c3d6",
          color: dark ? "#93a2bb" : "#55617a",
          "text-background-color": dark ? "#0f1b2e" : "#ffffff",
        })
        .update();
    });
  }, [lang, t, resolvedTheme, ready, r]);

  // node-type filter
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().forEach((n) => {
      if (hidden.has(n.data("type"))) n.addClass("hidden");
      else n.removeClass("hidden");
    });
  }, [hidden, ready]);

  useEffect(() => {
    const onChange = () => {
      setFull(document.fullscreenElement === wrapRef.current);
      setTimeout(() => {
        cyRef.current?.resize();
        cyRef.current?.fit(undefined, 24);
      }, 50);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const zoom = useCallback((f: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({ level: cy.zoom() * f, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }, []);

  const fit = useCallback(() => cyRef.current?.fit(undefined, 24), []);

  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrapRef.current?.requestFullscreen();
    } catch {
      /* fullscreen not allowed */
    }
  };

  const present = TYPES.filter((ty) => r.graph.nodes.some((n) => n.type === ty));
  return (
    <SectionCard
      title={t("graph_title")}
      subtitle={t("graph_sub")}
      icon={Network}
      action={
        <div className="flex gap-1.5">
          <GraphCtrl label={t("graph_zoom_in")} onClick={() => zoom(1.25)} icon={ZoomIn} />
          <GraphCtrl label={t("graph_zoom_out")} onClick={() => zoom(0.8)} icon={ZoomOut} />
          <GraphCtrl label={t("graph_fit")} onClick={fit} icon={Expand} />
          <GraphCtrl label={full ? t("graph_exit_fullscreen") : t("graph_fullscreen")} onClick={toggleFull} icon={full ? Minimize2 : Maximize2} />
        </div>
      }
    >
      <div ref={wrapRef} className={cn("relative flex flex-col gap-3 bg-card", full && "p-4")}>
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">{t("graph_filter")}</legend>
          {present.map((ty) => {
            const on = !hidden.has(ty);
            const st = NODE_STYLE[ty];
            return (
              <button
                key={ty}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setHidden((h) => {
                    const n = new Set(h);
                    if (n.has(ty)) n.delete(ty);
                    else n.add(ty);
                    return n;
                  })
                }
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition-opacity",
                  on ? "bg-background" : "opacity-45 line-through",
                )}
              >
                <span className={cn("inline-block size-3", st.legendShape)} style={{ background: ty === "assessment" ? VERDICT_HEX[r.verdict] : st.color }} aria-hidden />
                {t(st.key)}
              </button>
            );
          })}
        </fieldset>
        <div
          ref={boxRef}
          role="img"
          aria-label={`${t("graph_title")}: ${r.graph.nodes.length} / ${r.graph.edges.length}`}
          className={cn("w-full rounded-xl border bg-grid bg-background/60", full ? "h-[calc(100vh-180px)]" : "h-[380px]")}
        />
        <div className="min-h-[76px] rounded-xl border bg-muted/40 p-3 text-sm" aria-live="polite">
          {selected ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground">
                  {t("graph_details")} · {t(NODE_STYLE[selected.type].key)}
                </div>
                <div className="mt-0.5 break-words font-medium">{nodeText(t, r, selected).label}</div>
                <div className="mt-1 line-clamp-3 break-words text-muted-foreground">{nodeText(t, r, selected).detail}</div>
              </div>
              <Button variant="ghost" size="icon" className="size-7 shrink-0" onClick={() => setSelected(null)} aria-label={t("clear")}>
                <X className="size-4" />
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">{t("graph_click_hint")}</p>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
