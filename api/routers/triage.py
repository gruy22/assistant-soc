"""Endpoints /api/triage : analyser un ticket (résultat enregistré en base) et consulter les analyses."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

import db
import stats
import triage
from llm.clients import PROVIDERS

router = APIRouter(prefix="/api/triage", tags=["triage"])


class TriageRequest(BaseModel):
    ticket_id: str
    provider: str
    mode: triage.Mode = "complet"


@router.post("")
def triage_ticket(request: TriageRequest) -> dict:
    """Analyse un ticket de data/tickets.json et enregistre le résultat (les erreurs ne le sont pas)."""
    if request.provider not in PROVIDERS:
        raise HTTPException(400, f"Fournisseur inconnu : {request.provider}")
    try:
        return triage.analyse_ticket(request.ticket_id, request.provider, request.mode)
    except triage.UnknownTicket as exc:
        raise HTTPException(404, f"Ticket inconnu : {exc}") from exc
    except Exception as exc:
        raise HTTPException(502, f"Erreur {request.provider} : {type(exc).__name__} : {exc}") from exc


@router.get("/summary")
def summary() -> dict:
    """Tickets déjà analysés et répartition des sévérités, par fournisseur et par mode."""
    return {"tickets_total": len(triage.load_tickets()), "groups": db.summary()}


@router.get("/stats")
def statistics(mode: triage.Mode | None = None) -> dict:
    """Statistiques de l'écran Statistiques (dernière analyse de chaque ticket par modèle et mode)."""
    return stats.compute(mode)


@router.get("/analysed")
def analysed(provider: str, mode: triage.Mode) -> list[str]:
    """Identifiants des tickets déjà analysés avec ce fournisseur dans ce mode."""
    return sorted(db.analysed_ticket_ids(provider, mode))


@router.get("/analyses")
def analyses(
    ticket_id: str | None = None,
    provider: str | None = None,
    mode: triage.Mode | None = None,
    severity: str | None = None,
    limit: int = 100,
) -> list[dict]:
    """Détail des analyses, les plus récentes d'abord (filtrables, dont par sévérité)."""
    return db.list_analyses(ticket_id, provider, mode, min(max(limit, 1), 1000), severity)
