"""Core analysis: message lane + URL lane + evidence + bilingual texts + graph. In-memory only."""
from __future__ import annotations

import json
import re
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from . import i18n_text as T
from . import scoring
from .brands import brand_link_check, claimed_category, classify_sender, find_brands, official_owner
from .features import (MODEL_URL_FEATURES, domain_of, extract_url_features, find_urls, is_mainly_tamil,
                       is_whole_url, mask_text, match_rules, suspicious_words_in, tamil_ratio)
from .graph import build_graph
from .linkrules import is_chat_link, is_shortener
from .obsidian import letter_hash
from .pagedetect import detect_page
from .script_detect import LANGUAGE_NAME, detect_language
from .translator import TranslationError, TranslatorService

MODELS_DIR = Path(__file__).resolve().parents[1] / "models"
MAX_URLS = 10
# per-kind weights for the Tamil rule score (only used when tamil_limited)
RULE_WEIGHTS = {"urgency": 0.25, "threat": 0.30, "credentials": 0.35, "money": 0.30, "delivery": 0.25,
                "job": 0.30, "link": 0.15, "phone": 0.10}
TAMIL_RULE_SHARE = 0.6


class TranslationUnavailable(Exception):
    """A non-English message that needs the translator, which is not ready (code = API error code)."""

    def __init__(self, lang: str, code: str, reason: str = ""):
        super().__init__(f"{code} ({lang}): {reason}")
        self.lang, self.code, self.reason = lang, code, reason


@dataclass
class Models:
    text: object
    url: object
    metrics: dict

    @classmethod
    def load(cls, models_dir: Path = MODELS_DIR) -> "Models":
        text = joblib.load(models_dir / "text_lr.joblib")
        text.named_steps["features"].n_jobs = None  # parallel FeatureUnion only pays off when training
        url = joblib.load(models_dir / "url_model.joblib")
        if hasattr(url[-1], "n_jobs"):
            url[-1].n_jobs = 1
        return cls(text=text, url=url, metrics=json.loads((models_dir / "metrics.json").read_text(encoding="utf-8")))


def _level(p: float) -> str:
    th = {"scam": 0.7, "suspicious": 0.4}
    return "scam" if p >= th["scam"] else "suspicious" if p >= th["suspicious"] else "safe"


def _original_form(term: str, text: str) -> str:
    m = re.search(r"(?<!\w)" + re.escape(term).replace(r"\ ", r"\s+") + r"(?!\w)", text, re.IGNORECASE)
    return m.group(0) if m else term


def top_terms(model, text: str, k: int = 6) -> list[dict]:
    """TF-IDF value x LR coefficient over the word n-grams (readable terms), top-k positive."""
    union = model.named_steps["features"]
    word_vec = dict(union.transformer_list)["word"]
    coef = model.named_steps["clf"].coef_[0][: len(word_vec.vocabulary_)]
    x = word_vec.transform([text])
    if x.nnz == 0:
        return []
    contrib = x.data * coef[x.indices]
    names = word_vec.get_feature_names_out()
    order = np.argsort(-contrib)
    out = []
    for i in order[:k]:
        if contrib[i] <= 0:
            break
        out.append({"term": mask_text(_original_form(names[x.indices[i]], text)), "weight": round(float(contrib[i]), 4)})
    return out


def _evidence(eid: str, kind: str, terms, source: str, url: str = "") -> dict:
    return {"id": eid, "kind": kind, **T.evidence_text(kind, terms, url), "source": source,
            "terms": terms if isinstance(terms, list) else [str(terms)]}


def analyze_url(models: Models, url: str) -> dict:
    uid = f"url:{letter_hash(url, 8)}"
    feats = extract_url_features(url)
    prob = float(models.url.predict_proba(pd.DataFrame([feats])[MODEL_URL_FEATURES])[0, 1])
    shown = mask_text(url)
    host = domain_of(url)
    shortener, chat = is_shortener(host), is_chat_link(host)
    ev = []
    checks = [
        ("url_ip", feats["has_ip_host"], [shown]),
        ("url_shortener", shortener, [shown]),
        ("url_no_https", not feats["uses_https"], [shown]),
        ("url_suspicious_word", feats["suspicious_words_count"], suspicious_words_in(url)),
        ("url_suspicious_tld", feats["tld_suspicious"], ["." + domain_of(url).rsplit(".", 1)[-1]]),
        ("url_long", feats["url_length"] > 75, feats["url_length"]),
        ("url_many_subdomains", feats["num_subdomains"] >= 3, feats["num_subdomains"]),
        ("url_hyphens", feats["num_hyphens"] >= 2, feats["num_hyphens"]),
        ("url_many_special", feats["num_special"] >= 4, feats["num_special"]),
    ]
    for kind, hit, terms in checks:
        if hit:
            ev.append(_evidence(f"ev:{kind}:{uid[4:]}", kind, terms, uid))
    if chat:
        ev.append(_evidence(f"ev:whatsapp_chat:{uid[4:]}", "whatsapp_chat", [shown], uid))
    if prob >= 0.4 and not shortener and not chat:  # the model cannot judge a hidden destination or a chat link
        ev.append(_evidence(f"ev:url_model:{uid[4:]}", "url_model", round(prob * 100), uid, url=shown))
    return {"id": uid, "url": shown, "domain": domain_of(url), "probability": round(prob, 4),
            "shortener": shortener, "chat_link": chat, "features": feats, "evidence": ev}


def _translate(text: str, lang: str, translator: TranslatorService | None) -> str | None:
    """English translation of a non-English message, or None when Tamil falls back to its rule mode.
    Never lets an untranslated kn/hi/ml/te message reach the English model."""
    if translator is not None and translator.status == "ready" and translator.translator is not None:
        try:
            out = translator.translator.translate(text, lang).strip()
        except TranslationError as e:
            raise TranslationUnavailable(lang, "TRANSLATION_FAILED", str(e)) from e
        except Exception as e:  # model runtime errors
            raise TranslationUnavailable(lang, "TRANSLATION_FAILED", f"{type(e).__name__}: {e}") from e
        if not out:
            raise TranslationUnavailable(lang, "TRANSLATION_FAILED", "empty translation")
        return out
    if lang == "ta":
        return None  # keep the existing Tamil limited mode (English model + Tamil keyword rules)
    loading = translator is not None and translator.status == "loading"
    raise TranslationUnavailable(lang, "TRANSLATOR_LOADING" if loading else "TRANSLATION_UNAVAILABLE",
                                 translator.reason if translator else "no translator configured")


def analyze(models: Models, text: str, input_type: str = "auto", translator: TranslatorService | None = None,
            sender: str | None = None, combine: str = "combined", as_message: bool = False) -> dict:
    """translate-then-analyse: a Tamil/Kannada/Hindi/Malayalam/Telugu message is translated to English and the
    English text model scores the translation; URLs are always taken from the original text."""
    text = unicodedata.normalize("NFC", text).strip()
    tamil_found = bool(models.metrics.get("tamil_data_found"))
    url_only = input_type == "url" or (input_type == "auto" and is_whole_url(text))
    detected = "en" if url_only else detect_language(text)
    translation = _translate(text, detected, translator) if detected != "en" else None
    translated = translation is not None
    model_text = translation if translated else text
    ratio = tamil_ratio(text)
    mainly_tamil = is_mainly_tamil(text)
    tamil_limited = bool(mainly_tamil and not tamil_found and not url_only and not translated)

    page = None if url_only else detect_page(text)
    skip_message = bool(page) and not as_message  # a copied web page is not a message: no message verdict
    if page:
        page["message_analyzed"] = not skip_message
    evidence: list[dict] = []
    message = {"probability": None, "model_probability": None, "rule_probability": None, "top_terms": []}
    if url_only:
        urls = [text]
    else:
        urls = find_urls(text)[:MAX_URLS]
    if not url_only and not skip_message:
        model_p = float(models.text.predict_proba([model_text])[0, 1])
        hits = match_rules(text)
        if translated:  # English rule words found in the translation (links/phones come from the original)
            hits += [h for h in match_rules(model_text) if h["lang"] == "en"]
        merged: dict[str, list[str]] = {}
        for h in hits:
            merged.setdefault(h["kind"], [])
            merged[h["kind"]] += [t for t in h["terms"] if t.lower() not in {x.lower() for x in merged[h["kind"]]}]
        for kind, terms in merged.items():
            shown = [mask_text(t) for t in terms] if kind == "link" else terms
            evidence.append(_evidence(f"ev:{kind}", kind, shown, "message"))
        prob = model_p
        if tamil_limited:
            ta_kinds = {h["kind"] for h in hits if h["lang"] in ("ta", "any")}
            rule_p = 1.0 - float(np.prod([1 - RULE_WEIGHTS.get(k, 0.1) for k in ta_kinds])) if ta_kinds else 0.0
            message["rule_probability"] = round(rule_p, 4)
            prob = TAMIL_RULE_SHARE * rule_p + (1 - TAMIL_RULE_SHARE) * model_p
        terms = top_terms(models.text, model_text)
        message.update(probability=round(prob, 4), model_probability=round(model_p, 4), top_terms=terms)
        if prob >= 0.4 and terms:
            evidence.append(_evidence("ev:model_terms", "model_terms", [t["term"] for t in terms], "message"))

    url_results = [analyze_url(models, u) for u in urls]
    for u in url_results:
        evidence.extend(u["evidence"])

    # brand / link consistency and the optional sender (original text + translation, so ಜಿಯೋ -> "Jio" counts)
    brands = [] if url_only else find_brands(text, translation)
    link_check = brand_link_check(brands, [u["domain"] for u in url_results if u["domain"]])
    sender_type = classify_sender(sender)
    sender_shown = mask_text(sender.strip()) if sender_type == "mobile" else (sender or "").strip().upper()[:24]
    sender_claim = claimed_category(brands, text, translation) if sender_type == "mobile" else None
    if link_check and link_check["status"] == "official":
        evidence.append(_evidence("ev:official_link", "official_link", [link_check["brand"], link_check["domain"]], "message"))
    elif link_check:
        evidence.append(_evidence("ev:brand_mismatch", "brand_mismatch", [link_check["brand"], link_check["domain"]], "message"))
    if sender_type == "dlt":
        evidence.append(_evidence("ev:sender_dlt", "sender_dlt", [sender_shown], "message"))
    elif sender_type == "mobile" and sender_claim:
        evidence.append(_evidence("ev:sender_mobile", "sender_mobile", [sender_shown, sender_claim], "message"))

    if combine == "max":  # the pre-3B rule, kept only so evaluations can reproduce "before" numbers
        probs = [message["probability"] or 0.0] + [u["probability"] for u in url_results]
        final = round(max(probs), 4)
        breakdown = None
    else:
        base, source = (message["probability"] or 0.0, "message") if not url_only else (
            url_results[0]["probability"] if url_results else 0.0, "url")
        judged = [u for u in url_results if not u["shortener"] and not u["chat_link"]]
        risky = max((u for u in judged if not official_owner(u["domain"] or "")),
                    key=lambda u: u["probability"], default=None)
        short = next((u for u in url_results if u["shortener"]), None)
        shortener = {"url": short["url"], "word": bool(short["features"]["suspicious_words_count"])} if short else None
        who = (brands[0].name if brands else claimed_category([], text, translation)) if not url_only else None
        wa_claim = bool(who and any(u["chat_link"] for u in url_results))
        if wa_claim:
            evidence.append(_evidence("ev:whatsapp_claim", "whatsapp_claim", [who], "message"))
        breakdown = scoring.combine(base, source, risky, link_check, sender_type, sender_claim, sender_shown,
                                    shortener=shortener, whatsapp_claim=wa_claim)
        final = breakdown["final"]
    level = _level(final)
    pct = round(final * 100)
    kinds = {e["kind"] for e in evidence}
    reasons_en, reasons_ta = [], []
    for k in T.REASON_PRIORITY:
        if k in kinds and T.reason(k, "en") not in reasons_en:
            reasons_en.append(T.reason(k, "en"))
            reasons_ta.append(T.reason(k, "ta"))
        if len(reasons_en) == 3:
            break
    subj = T.SUBJECT["url" if url_only else "message"]
    fill = {"subject_en": subj["en"], "subject_ta": subj["ta"], "pct": pct,
            "reasons_en": ", ".join(reasons_en) or T.NO_REASONS["en"],
            "reasons_ta": ", ".join(reasons_ta) or T.NO_REASONS["ta"]}
    expl_en = T.EXPLANATION[level]["en"].format(**fill)
    expl_ta = T.EXPLANATION[level]["ta"].format(**fill)

    masked = mask_text(text)
    msg_pct = {lang: (f"{round(message['probability'] * 100)}%" if message["probability"] is not None
                      else T.REPORT["not_applicable"][lang]) for lang in ("en", "ta")}
    summary = {lang: T.REPORT[lang].format(explanation=expl_en if lang == "en" else expl_ta, msg_pct=msg_pct[lang],
                                           n_urls=len(url_results), n_ev=len(evidence),
                                           rule=T.PROBABILITY_RULE[lang]) for lang in ("en", "ta")}
    v = T.VERDICTS[level]
    result = {
        "id": uuid.uuid4().hex[:8].translate(str.maketrans("0123456789", "ghijklmnop")),
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "input_type": "url" if url_only else "message",
        "language": LANGUAGE_NAME[detected] if detected in ("kn", "hi", "ml", "te") or translated
        else ("tamil" if mainly_tamil else ("mixed" if ratio > 0.15 else "english")),
        "detected_language": detected,
        "translated": translated,
        # both masked like the report text, so browser history never holds raw phone numbers or e-mails
        "original_text": masked,
        "translation": mask_text(translation) if translated else None,
        "translator": translator.name if translated and translator else None,
        "score_breakdown": breakdown,
        "page_detected": page,
        "sender_type": sender_type,
        "brands": [b.name for b in brands],
        "verdict": level, "verdict_en": v["en"], "verdict_ta": v["ta"],
        "explanation_en": expl_en, "explanation_ta": expl_ta,
        "probability": final,
        "probability_rule_en": T.PROBABILITY_RULE["en"], "probability_rule_ta": T.PROBABILITY_RULE["ta"],
        "tamil_limited": tamil_limited,
        "tamil_notice_en": T.TAMIL_LIMITED["en"] if tamil_limited else None,
        "tamil_notice_ta": T.TAMIL_LIMITED["ta"] if tamil_limited else None,
        "message": message, "urls": url_results, "evidence": evidence,
        "report": {"summary_en": summary["en"], "summary_ta": summary["ta"], "masked_text": masked},
        "data_source": models.metrics.get("data_source", "kaggle"),
        "model_version": models.metrics.get("model_version", "unknown"),
        "disclaimer_en": T.DISCLAIMER["en"], "disclaimer_ta": T.DISCLAIMER["ta"],
    }
    result["graph"] = build_graph(result)
    return result
