"""Threat graph: nodes and edges built ONLY from data extracted in this analysis.

Edges: message -contains-> url, url -hosted on-> domain, message|url -evidence-> evidence,
message -scored by-> assessment, assessment -summarised in-> report.
"""
from __future__ import annotations

from .i18n_text import GRAPH, VERDICTS


def _edge(src: str, dst: str, kind: str) -> dict:
    e = GRAPH["edges"][kind]
    return {"source": src, "target": dst, "label_en": e["en"], "label_ta": e["ta"]}


def build_graph(result: dict) -> dict:
    nodes: list[dict] = []
    edges: list[dict] = []
    msg_id = "message"
    nodes.append({"id": msg_id, "type": "message", "label_en": GRAPH["message"]["en"],
                  "label_ta": GRAPH["message"]["ta"], "detail_en": result["report"]["masked_text"][:280],
                  "detail_ta": result["report"]["masked_text"][:280],
                  "probability": result["message"]["probability"]})
    seen_domains: set[str] = set()
    for u in result["urls"]:
        nodes.append({"id": u["id"], "type": "url", "label_en": u["url"], "label_ta": u["url"],
                      "detail_en": u["url"], "detail_ta": u["url"], "probability": u["probability"]})
        edges.append(_edge(msg_id, u["id"], "contains"))
        if u["domain"]:
            dom_id = f"domain:{u['domain']}"
            if dom_id not in seen_domains:
                seen_domains.add(dom_id)
                nodes.append({"id": dom_id, "type": "domain", "label_en": u["domain"], "label_ta": u["domain"],
                              "detail_en": u["domain"], "detail_ta": u["domain"]})
            edges.append(_edge(u["id"], dom_id, "hosted_on"))
    for ev in result["evidence"]:
        nodes.append({"id": ev["id"], "type": "evidence", "label_en": ev["label_en"], "label_ta": ev["label_ta"],
                      "detail_en": ev["detail_en"], "detail_ta": ev["detail_ta"]})
        edges.append(_edge(ev["source"], ev["id"], "evidence"))
    pct = round(result["probability"] * 100)
    v = VERDICTS[result["verdict"]]
    nodes.append({"id": "assessment", "type": "assessment",
                  "label_en": GRAPH["assessment"]["en"].format(verdict_en=v["en"], pct=pct),
                  "label_ta": GRAPH["assessment"]["ta"].format(verdict_ta=v["ta"], pct=pct),
                  "detail_en": result["explanation_en"], "detail_ta": result["explanation_ta"],
                  "probability": result["probability"]})
    edges.append(_edge(msg_id, "assessment", "scored_by"))
    nodes.append({"id": "report", "type": "report", "label_en": GRAPH["report"]["en"], "label_ta": GRAPH["report"]["ta"],
                  "detail_en": result["report"]["summary_en"], "detail_ta": result["report"]["summary_ta"]})
    edges.append(_edge("assessment", "report", "summarised_in"))
    ids = {n["id"] for n in nodes}
    edges = [e for e in edges if e["source"] in ids and e["target"] in ids]
    return {"nodes": nodes, "edges": edges}
