"""Export an analysis as a .zip of Obsidian Markdown notes whose [[wikilinks]] mirror the graph edges.

Domain-<domain>.md and Evidence-<kind>.md have stable names and generic content, so repeated
exports unzipped into one vault merge into a single, growing graph.
"""
from __future__ import annotations

import hashlib
import io
import re
import zipfile

from .features import mask_text
from .i18n_text import DISCLAIMER, OBSIDIAN, PROBABILITY_RULE, VERDICTS


def _safe(name: str) -> str:
    return re.sub(r"[^\w.\-]+", "-", name).strip("-")[:80] or "x"


_LETTERS = str.maketrans("0123456789", "ghijklmnop")


def letter_hash(s: str, n: int = 10) -> str:
    """Hash without digits, so the final masking pass can never alter a note name."""
    return hashlib.sha1(s.encode()).hexdigest()[:n].translate(_LETTERS)


def url_note(url: str) -> str:
    return f"URL-{letter_hash(url)}"


def _front(kind: str, lang: str, date: str, probability=None, extra: dict | None = None) -> str:
    lines = ["---", f"type: {kind}"]
    if probability is not None:
        lines.append(f"probability: {probability:.3f}")
    lines += [f"date: {date}", f"language: {'tamil' if lang == 'ta' else 'english'}", f"tags: [sentrix/{kind}]"]
    for k, v in (extra or {}).items():
        lines.append(f'{k}: "{v}"')
    lines.append("---")
    return "\n".join(lines) + "\n\n"


def build_zip(result: dict, lang: str) -> tuple[bytes, str]:
    L = OBSIDIAN[lang]
    rid = result["id"]
    date = result["created_at"][:10]
    nodes = {n["id"]: n for n in result["graph"]["nodes"]}
    out_edges: dict[str, list[dict]] = {}
    for e in result["graph"]["edges"]:
        out_edges.setdefault(e["source"], []).append(e)

    def note_name(node_id: str) -> str:
        n = nodes[node_id]
        t = n["type"]
        if t == "message":
            return f"Message-{rid}"
        if t == "url":
            return url_note(n["label_en"])
        if t == "domain":
            return f"Domain-{_safe(n['label_en'])}"
        if t == "evidence":
            kind = next((ev["kind"] for ev in result["evidence"] if ev["id"] == node_id), "evidence")
            return f"Evidence-{_safe(kind)}"
        return f"{t.capitalize()}-{rid}"

    def links(node_id: str) -> str:
        rows = [f"- {e[f'label_{lang}']} → [[{note_name(e['target'])}]]" for e in out_edges.get(node_id, [])]
        return "\n".join(dict.fromkeys(rows)) + "\n" if rows else ""

    files: dict[str, str] = {}
    verdict = VERDICTS[result["verdict"]][lang]
    for nid, n in nodes.items():
        name = note_name(nid)
        t = n["type"]
        tag = f"#sentrix/{t}"
        if t == "message":
            body = (f"# {n[f'label_{lang}']} {rid}\n\n{tag}\n\n## {L['masked_text']}\n\n> "
                    + result["report"]["masked_text"].replace("\n", "\n> ") + "\n\n")
            ev_lines = [f"- **{ev[f'label_{lang}']}** – {ev[f'detail_{lang}']}" for ev in result["evidence"]
                        if ev["source"] == nid]
            if ev_lines:
                body += f"## {L['evidence']}\n\n" + "\n".join(ev_lines) + "\n\n"
            body += f"## {L['links']}\n\n" + links(nid)
            files[name] = _front("message", lang, date, n.get("probability")) + body
        elif t == "url":
            u = next(x for x in result["urls"] if x["id"] == nid)
            feats = "\n".join(f"- {k}: {v}" for k, v in u["features"].items())
            ev_lines = "\n".join(f"- **{ev[f'label_{lang}']}** – {ev[f'detail_{lang}']}" for ev in u["evidence"])
            body = (f"# {u['url']}\n\n{tag}\n\n{L['probability']}: {u['probability']:.0%}\n\n"
                    f"## {L['evidence']}\n\n{ev_lines}\n\n## {L['features']}\n\n{feats}\n\n## {L['links']}\n\n{links(nid)}")
            files[name] = _front("url", lang, date, u["probability"], {"domain": u["domain"]}) + body
        elif t == "domain":
            files[name] = _front("domain", lang, date) + f"# {n['label_en']}\n\n{tag}\n\n{L['domain_note']}\n"
        elif t == "evidence":
            files.setdefault(name, _front("evidence", lang, date) +
                             f"# {n[f'label_{lang}']}\n\n{tag}\n\n{L['evidence_note']}\n")
        elif t == "assessment":
            body = (f"# {n[f'label_{lang}']}\n\n{tag}\n\n**{L['verdict']}:** {verdict}  \n"
                    f"**{L['probability']}:** {result['probability']:.0%}\n\n{result[f'explanation_{lang}']}\n\n"
                    f"**{L['rule']}:** {PROBABILITY_RULE[lang]}\n\n## {L['links']}\n\n{links(nid)}")
            files[name] = _front("assessment", lang, date, result["probability"], {"verdict": verdict}) + body
        elif t == "report":
            body = (f"# {n[f'label_{lang}']} {rid}\n\n{tag}\n\n## {L['summary']}\n\n{result['report'][f'summary_{lang}']}\n\n"
                    f"## {L['masked_text']}\n\n> {result['report']['masked_text']}\n\n"
                    f"## {L['disclaimer']}\n\n{DISCLAIMER[lang]}\n")
            files[name] = _front("report", lang, date, result["probability"]) + body

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            # defence in depth: every note passes through the masker once more
            z.writestr(f"SENTRIX/{name}.md", mask_text(content))
    return buf.getvalue(), f"sentrix-{rid}-{lang}.zip"
