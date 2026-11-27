"""Endpoint /api/tickets : contenu des tickets de data/tickets.json."""

from fastapi import APIRouter, HTTPException

import triage

router = APIRouter(prefix="/api/tickets", tags=["tickets"])


@router.get("")
def tickets() -> list[dict]:
    """Tous les tickets (500, environ 180 Ko) : le frontend les charge une fois pour afficher
    catégorie et hôte dans ses listes."""
    return triage.load_tickets()


@router.get("/{ticket_id}")
def ticket(ticket_id: str) -> dict:
    """Contenu complet d'un ticket (champs variables selon sa catégorie)."""
    found = triage.get_ticket(ticket_id)
    if found is None:
        raise HTTPException(404, f"Ticket inconnu : {ticket_id}")
    return found
