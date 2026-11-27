"""Statistiques sur la base des analyses (écran Statistiques du frontend).

Sauf mention contraire, chaque calcul porte sur la **dernière analyse** de chaque ticket
pour un couple (fournisseur, mode) : un ticket réanalysé ne compte qu'une fois.
Les tickets sont croisés avec data/tickets.json (catégorie, marqueur « autorisé par la DSI »).
"""

from collections import Counter, defaultdict
from itertools import combinations

import db
from triage import load_tickets

GroupKey = tuple[str, str]  # (provider, mode)

# Rang des sévérités pour classer les désaccords (HIGH contre LOW = écart maximal).
# INCERTITUDE et NON RECONNUE n'ont pas de rang : leurs désaccords passent après.
_RANK = {"HIGH": 3, "MEDIUM": 2, "LOW": 1}


def _group(provider: str, mode: str, model: str) -> dict:
    return {"provider": provider, "mode": mode, "model": model, "analysed": 0, "severities": {}}


def _add(group: dict, severity: str) -> None:
    group["analysed"] += 1
    group["severities"][severity] = group["severities"].get(severity, 0) + 1


def compute(mode: str | None = None) -> dict:
    tickets = {t["id"]: t for t in load_tickets()}
    latest = db.latest_analyses(mode)
    history = db.analyses_overview(mode)

    # Par fournisseur et mode : avancement, sévérités, durée moyenne
    groups: dict[GroupKey, dict] = {}
    durations: dict[GroupKey, list[float]] = defaultdict(list)
    # Par ticket : sévérité donnée par chaque (fournisseur, mode), pour l'accord entre modèles
    by_ticket: dict[str, dict[GroupKey, str]] = defaultdict(dict)
    # Par catégorie de ticket, puis par (fournisseur, mode)
    by_category: dict[str, dict[GroupKey, dict]] = defaultdict(dict)
    # Tickets marqués « autorisé par la DSI » (faux positifs connus)
    whitelisted: dict[GroupKey, dict] = {}

    for row in latest:
        key = (row["provider"], row["mode"])
        group = groups.setdefault(key, _group(*key, row["model"]))
        _add(group, row["severity"])
        durations[key].append(row["duration_s"])
        by_ticket[row["ticket_id"]][key] = row["severity"]

        ticket = tickets.get(row["ticket_id"], {})
        category = ticket.get("category", "Inconnue")
        _add(by_category[category].setdefault(key, _group(*key, row["model"])), row["severity"])
        if ticket.get("whitelisted_by_dsi"):
            _add(whitelisted.setdefault(key, _group(*key, row["model"])), row["severity"])

    for key, group in groups.items():
        group["avg_duration_s"] = round(sum(durations[key]) / len(durations[key]), 1)

    category_totals = Counter(t.get("category", "Inconnue") for t in tickets.values())
    order = sorted(groups)

    return {
        "tickets_total": len(tickets),
        "mode": mode,
        "overview": {
            "tickets_analysed": len(by_ticket),
            "analyses_total": history["analyses_total"],
            "latest_total": len(latest),
            "high_share": round(sum(1 for r in latest if r["severity"] == "HIGH") / len(latest), 3) if latest else None,
            "avg_duration_s": history["avg_duration_s"],
        },
        "groups": [groups[k] for k in order],
        "by_category": [
            {
                "category": category,
                "tickets": category_totals[category],
                "groups": [by_category[category][k] for k in order if k in by_category[category]],
            }
            for category in sorted(category_totals, key=lambda c: (-category_totals[c], c))
        ],
        "whitelisted": {
            "tickets": sum(1 for t in tickets.values() if t.get("whitelisted_by_dsi")),
            "groups": [whitelisted[k] for k in order if k in whitelisted],
        },
        "agreement": _agreement(by_ticket, order),
    }


def _agreement(by_ticket: dict[str, dict[GroupKey, str]], keys: list[GroupKey]) -> list[dict]:
    """Pour chaque paire de fournisseurs dans le même mode : tickets communs, accords,
    tableau croisé des sévérités (sévérité de A -> sévérité de B -> nombre) et liste
    des tickets en désaccord (les plus grands écarts d'abord)."""
    pairs = []
    for a, b in combinations(keys, 2):
        if a[1] != b[1]:  # on ne compare que des analyses faites dans le même mode
            continue
        common = [(tid, sev[a], sev[b]) for tid, sev in by_ticket.items() if a in sev and b in sev]
        if not common:
            continue
        matrix: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for _, sa, sb in common:
            matrix[sa][sb] += 1
        # Tickets à revoir : les plus grands écarts d'abord, puis par numéro
        disagreements = sorted(
            ({"ticket_id": tid, "a": sa, "b": sb} for tid, sa, sb in common if sa != sb),
            key=lambda d: (-abs(_RANK.get(d["a"], 0) - _RANK.get(d["b"], 0)) if d["a"] in _RANK and d["b"] in _RANK else 0, d["ticket_id"]),
        )
        pairs.append({
            "mode": a[1],
            "a": a[0],
            "b": b[0],
            "common": len(common),
            "same": sum(1 for _, sa, sb in common if sa == sb),
            "matrix": {sa: dict(row) for sa, row in matrix.items()},
            "disagreements": disagreements,
        })
    return pairs
