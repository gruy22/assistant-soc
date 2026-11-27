"""Base SQLite des analyses de tickets : une ligne par analyse réussie, historique conservé.

Emplacement : variable d'environnement DB_PATH, sinon var/assistant-soc.db à la racine du projet
(ignoré par git). En prod, var/ est un volume Docker qui survit aux redéploiements.
Une connexion par opération : l'API traite les requêtes dans plusieurs threads.
"""

import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "var" / "assistant-soc.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS analyses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id   TEXT NOT NULL,
    provider    TEXT NOT NULL,
    model       TEXT NOT NULL,
    mode        TEXT NOT NULL,
    severity    TEXT NOT NULL,
    answer      TEXT NOT NULL,
    duration_s  REAL NOT NULL,
    analysed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analyses_lookup ON analyses (provider, mode, ticket_id);
"""


def db_path() -> Path:
    return Path(os.getenv("DB_PATH") or DEFAULT_DB_PATH)


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(db_path(), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        with conn:  # commit, ou rollback en cas d'erreur
            yield conn
    finally:
        conn.close()


def init_db() -> None:
    """Crée le fichier et la table s'ils n'existent pas."""
    db_path().parent.mkdir(parents=True, exist_ok=True)
    with _connect() as conn:
        # WAL : lectures possibles pendant une écriture (analyses en lot + consultation)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript(SCHEMA)


def add_analysis(
    ticket_id: str, provider: str, model: str, mode: str, severity: str, answer: str, duration_s: float
) -> dict:
    analysed_at = datetime.now(UTC).isoformat(timespec="seconds")
    with _connect() as conn:
        cursor = conn.execute(
            "INSERT INTO analyses (ticket_id, provider, model, mode, severity, answer, duration_s, analysed_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (ticket_id, provider, model, mode, severity, answer, duration_s, analysed_at),
        )
        row = conn.execute("SELECT * FROM analyses WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return dict(row)


def analysed_ticket_ids(provider: str, mode: str) -> set[str]:
    """Tickets ayant déjà une analyse réussie avec ce fournisseur dans ce mode."""
    with _connect() as conn:
        rows = conn.execute(
            "SELECT DISTINCT ticket_id FROM analyses WHERE provider = ? AND mode = ?", (provider, mode)
        ).fetchall()
    return {r["ticket_id"] for r in rows}


def summary() -> list[dict]:
    """Par fournisseur et par mode : nombre de tickets analysés et répartition des sévérités
    (dernière analyse de chaque ticket)."""
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT provider, mode, severity, COUNT(*) AS n
            FROM analyses a
            WHERE id = (SELECT MAX(id) FROM analyses b
                        WHERE b.ticket_id = a.ticket_id AND b.provider = a.provider AND b.mode = a.mode)
            GROUP BY provider, mode, severity
            """
        ).fetchall()
    groups: dict[tuple[str, str], dict] = {}
    for r in rows:
        group = groups.setdefault(
            (r["provider"], r["mode"]),
            {"provider": r["provider"], "mode": r["mode"], "analysed": 0, "severities": {}},
        )
        group["analysed"] += r["n"]
        group["severities"][r["severity"]] = r["n"]
    return sorted(groups.values(), key=lambda g: (g["provider"], g["mode"]))


def latest_analyses(mode: str | None = None) -> list[dict]:
    """Dernière analyse de chaque ticket pour chaque (fournisseur, mode), filtrable par mode."""
    query = """
        SELECT ticket_id, provider, model, mode, severity, duration_s
        FROM analyses a
        WHERE id = (SELECT MAX(id) FROM analyses b
                    WHERE b.ticket_id = a.ticket_id AND b.provider = a.provider AND b.mode = a.mode)
    """
    params: list[str] = []
    if mode:
        query += " AND mode = ?"
        params.append(mode)
    with _connect() as conn:
        return [dict(r) for r in conn.execute(query, params).fetchall()]


def analyses_overview(mode: str | None = None) -> dict:
    """Toutes les analyses enregistrées (historique compris) : nombre et durée moyenne."""
    query = "SELECT COUNT(*) AS n, AVG(duration_s) AS avg FROM analyses"
    params: list[str] = []
    if mode:
        query += " WHERE mode = ?"
        params.append(mode)
    with _connect() as conn:
        row = conn.execute(query, params).fetchone()
    return {"analyses_total": row["n"], "avg_duration_s": round(row["avg"], 1) if row["avg"] is not None else None}


def list_analyses(
    ticket_id: str | None = None,
    provider: str | None = None,
    mode: str | None = None,
    limit: int = 100,
    severity: str | None = None,
) -> list[dict]:
    """Analyses les plus récentes d'abord, filtrables."""
    filters = {"ticket_id": ticket_id, "provider": provider, "mode": mode, "severity": severity}
    where = [f"{column} = ?" for column, value in filters.items() if value is not None]
    params = [value for value in filters.values() if value is not None]
    query = "SELECT * FROM analyses"
    if where:
        query += " WHERE " + " AND ".join(where)
    query += " ORDER BY id DESC LIMIT ?"
    with _connect() as conn:
        rows = conn.execute(query, [*params, limit]).fetchall()
    return [dict(r) for r in rows]
