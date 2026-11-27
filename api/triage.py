"""Analyse (tri) d'un ticket SOC par un LLM, avec enregistrement du résultat en base."""

import json
import re
import time
from functools import cache
from pathlib import Path
from typing import Literal

import db
from llm.clients import PROVIDERS

TICKETS_FILE = Path(__file__).resolve().parent.parent / "data" / "tickets.json"

Mode = Literal["rapide", "complet"]

# Ligne « Sévérité : HIGH » du format de sortie imposé par le prompt SOC (gras Markdown toléré)
SEVERITY_RE = re.compile(r"s[ée]v[ée]rit[ée]\W*(HIGH|MEDIUM|LOW|INCERTITUDE)", re.IGNORECASE)

# Mode rapide : seule la sévérité est demandée. L'explication et les actions représentent
# l'essentiel des tokens générés, donc du temps d'analyse (≈ 140 tokens par ticket).
# Les modèles ignorent souvent la consigne (le prompt SOC impose le format complet) : la réponse
# est donc aussi coupée après FAST_MAX_TOKENS, la ligne « Sévérité » arrivant en premier.
FAST_INSTRUCTIONS = (
    "Mode tri rapide : réponds uniquement par la ligne « Sévérité : <HIGH, MEDIUM, LOW ou incertitude> », "
    "sans explication ni actions."
)
FAST_MAX_TOKENS = 12


class UnknownTicket(LookupError):
    pass


@cache
def _tickets_by_id() -> dict[str, dict]:
    return {t["id"]: t for t in load_tickets()}


def load_tickets(limit: int | None = None) -> list[dict]:
    return json.loads(TICKETS_FILE.read_text(encoding="utf-8"))[:limit]


def extract_severity(answer: str) -> str:
    match = SEVERITY_RE.search(answer)
    return match.group(1).upper() if match else "NON RECONNUE"


def analyse_ticket(ticket_id: str, provider: str, mode: Mode) -> dict:
    """Analyse le ticket avec le fournisseur choisi et enregistre le résultat.

    Lève UnknownTicket, KeyError (fournisseur inconnu) ou l'erreur du LLM : rien n'est alors enregistré.
    """
    ticket = _tickets_by_id().get(ticket_id)
    if ticket is None:
        raise UnknownTicket(ticket_id)
    call, model = PROVIDERS[provider]
    prompt = "Analyse ce ticket SOC :\n" + json.dumps(ticket, ensure_ascii=False, indent=2)
    fast = mode == "rapide"
    start = time.perf_counter()
    answer = call(prompt, FAST_INSTRUCTIONS if fast else None, None, FAST_MAX_TOKENS if fast else None)
    duration_s = round(time.perf_counter() - start, 1)
    return db.add_analysis(ticket_id, provider, model, mode, extract_severity(answer), answer, duration_s)
