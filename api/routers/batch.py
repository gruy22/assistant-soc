"""Endpoints /api/batch : analyse en lot des tickets de data/tickets.json, lancée et suivie depuis
le frontend. Chaque analyse est enregistrée en base (triage.analyse_ticket), dans le processus de
l'API : pas d'appel HTTP vers soi-même.

Une analyse au plus par fournisseur ; l'état est en mémoire (perdu si le serveur redémarre,
y compris lors d'un rechargement automatique après modification d'un fichier .py)."""

import threading
import time
from collections import Counter

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import db
import triage
from llm.clients import PROVIDERS

router = APIRouter(prefix="/api/batch", tags=["batch"])


class BatchJob:
    def __init__(self, provider: str, total: int, mode: triage.Mode, skipped: int) -> None:
        self.provider = provider
        self.total = total
        self.mode = mode  # "rapide" (sévérité seule) ou "complet"
        self.skipped = skipped  # tickets déjà analysés, ignorés
        self.done = 0
        self.counts: Counter[str] = Counter()
        self.errors: list[str] = []
        self.status = "running"  # running, stopping, stopped, done
        self.started = time.time()
        self.finished: float | None = None
        self.stop = threading.Event()
        self.lock = threading.Lock()

    def add(self, result: dict) -> None:
        with self.lock:
            self.done += 1
            self.counts[result["severity"]] += 1
            if result["severity"] == "ERREUR" and len(self.errors) < 5:
                self.errors.append(f"{result['id']} : {result['error']}")

    def snapshot(self) -> dict:
        with self.lock:
            elapsed = (self.finished or time.time()) - self.started
            remaining = self.total - self.done
            # Estimation au débit moyen observé depuis le début
            eta = elapsed / self.done * remaining if self.done and self.status == "running" else None
            return {
                "provider": self.provider,
                "model": PROVIDERS[self.provider][1],
                "mode": self.mode,
                "status": self.status,
                "total": self.total,
                "skipped": self.skipped,
                "done": self.done,
                "counts": dict(self.counts),
                "errors": self.errors,
                "elapsed_s": round(elapsed),
                "eta_s": round(eta) if eta is not None else None,
                # Débit moyen (appels simultanés compris) : temps réel par ticket
                "per_ticket_s": round(elapsed / self.done, 1) if self.done else None,
            }


_jobs: dict[str, BatchJob] = {}
_jobs_lock = threading.Lock()


def _run_job(job: BatchJob, tickets: list[dict]) -> None:
    try:
        triage.run_batch(job.provider, job.mode, tickets, on_result=job.add, stop=job.stop)
    finally:
        with job.lock:
            job.status = "stopped" if job.stop.is_set() else "done"
            job.finished = time.time()


@router.get("")
def batch_status() -> dict:
    """Nombre de tickets disponibles et état de la dernière analyse en lot de chaque fournisseur."""
    return {
        "tickets_total": len(triage.load_tickets()),
        "jobs": {name: job.snapshot() for name, job in _jobs.items()},
    }


class StartRequest(BaseModel):
    # Nombre de tickets à analyser (les premiers du fichier) ; absent = tous
    limit: int | None = Field(default=None, ge=1)
    # « rapide » : sévérité seule ; « complet » : sévérité, explication et actions
    mode: triage.Mode = "complet"
    # Ne pas réanalyser les tickets déjà en base pour ce fournisseur et ce mode
    skip_analysed: bool = True


@router.post("/{provider}/start")
def batch_start(provider: str, body: StartRequest | None = None) -> dict:
    """Lance l'analyse des tickets avec le fournisseur choisi."""
    if provider not in PROVIDERS:
        raise HTTPException(400, f"Fournisseur inconnu : {provider}")
    body = body or StartRequest()
    with _jobs_lock:
        current = _jobs.get(provider)
        if current and current.status in ("running", "stopping"):
            raise HTTPException(409, f"Une analyse {provider} est déjà en cours")
        tickets = triage.load_tickets(body.limit)
        skipped = 0
        if body.skip_analysed:
            done_ids = db.analysed_ticket_ids(provider, body.mode)
            pending = [t for t in tickets if t["id"] not in done_ids]
            skipped = len(tickets) - len(pending)
            tickets = pending
        job = BatchJob(provider, len(tickets), body.mode, skipped)
        _jobs[provider] = job
    threading.Thread(target=_run_job, args=(job, tickets), daemon=True).start()
    return job.snapshot()


@router.post("/{provider}/stop")
def batch_stop(provider: str) -> dict:
    """Arrête l'analyse : les tickets en cours se terminent, les suivants ne sont pas lancés."""
    job = _jobs.get(provider)
    if not job or job.status != "running":
        raise HTTPException(409, f"Aucune analyse {provider} en cours")
    with job.lock:
        job.status = "stopping"
    job.stop.set()
    return job.snapshot()
