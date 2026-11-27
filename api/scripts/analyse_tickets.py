"""Analyse les tickets de data/tickets.json avec un LLM et compte les tickets par sévérité.

Chaque ticket est envoyé à l'endpoint POST /triage de l'API (qui doit tourner) : l'analyse est
enregistrée dans la base de l'API visée (dev ou prod). Les tickets déjà analysés avec le même
fournisseur dans le même mode sont ignorés, sauf avec --tout.
Le playground utilise aussi ce script (fonction `run_analysis`) pour ses boutons d'analyse.

Usage (depuis api/) :
    uv run python scripts/analyse_tickets.py --provider gemini
    uv run python scripts/analyse_tickets.py --provider phi4 --limit 10 --output resultats.json
    uv run python scripts/analyse_tickets.py --provider phi4 --rapide   # sévérité seule, bien plus rapide
    uv run python scripts/analyse_tickets.py --provider phi4 --tout     # réanalyse aussi les tickets déjà faits
"""

import argparse
import json
import sys
import threading
import time
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from triage import load_tickets  # noqa: E402

SEVERITIES = ["HIGH", "MEDIUM", "LOW", "INCERTITUDE"]
TIMEOUT_S = 600
# Ollama sur CPU traite un appel à la fois : en envoyer plusieurs ne fait que créer une file
# d'attente et favorise ses erreurs 500 intermittentes.
DEFAULT_WORKERS = {"phi4": 1, "qwen": 1}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--provider", required=True, help="fournisseur enregistré (ex. gemini, phi4)")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="adresse de l'API")
    parser.add_argument("--limit", type=int, help="ne prendre que les N premiers tickets")
    parser.add_argument("--workers", type=int, help="appels simultanés (défaut : 1 pour les modèles locaux, 4 sinon)")
    parser.add_argument("--output", type=Path, help="fichier JSON où enregistrer le détail par ticket")
    parser.add_argument("--rapide", action="store_true", help="ne demander que la sévérité (bien plus rapide)")
    parser.add_argument("--tout", action="store_true", help="réanalyser aussi les tickets déjà analysés")
    return parser.parse_args()


def analyse(client: httpx.Client, url: str, provider: str, ticket: dict, fast: bool = False) -> dict:
    """Fait analyser un ticket par l'API et renvoie sa sévérité (ou l'erreur)."""
    payload = {"ticket_id": ticket["id"], "provider": provider, "mode": "rapide" if fast else "complet"}
    try:
        response = client.post(f"{url}/triage", json=payload)
        data = response.json()
        if response.is_error:
            return {"id": ticket["id"], "severity": "ERREUR", "error": data.get("detail", response.text)}
        return {"id": ticket["id"], "severity": data["severity"], "answer": data["answer"]}
    except (httpx.HTTPError, ValueError) as exc:
        return {"id": ticket["id"], "severity": "ERREUR", "error": f"{type(exc).__name__} : {exc}"}


def already_analysed(url: str, provider: str, fast: bool) -> set[str]:
    """Tickets déjà analysés dans la base de l'API visée, pour ce fournisseur et ce mode."""
    params = {"provider": provider, "mode": "rapide" if fast else "complet"}
    return set(httpx.get(f"{url}/triage/analysed", params=params, timeout=30).raise_for_status().json())


def run_analysis(
    url: str,
    provider: str,
    tickets: list[dict],
    workers: int | None = None,
    on_result: Callable[[dict], None] | None = None,
    stop: threading.Event | None = None,
    fast: bool = False,
) -> list[dict]:
    """Analyse les tickets en parallèle ; `on_result` est appelé après chaque ticket.

    Si `stop` est déclenché, les tickets pas encore envoyés sont abandonnés.
    `fast` : mode rapide, seule la sévérité est demandée au modèle.
    `workers` : appels simultanés ; par défaut DEFAULT_WORKERS[provider], sinon 4.
    """
    workers = workers or DEFAULT_WORKERS.get(provider, 4)
    results = []
    with httpx.Client(timeout=TIMEOUT_S) as client, ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(analyse, client, url, provider, t, fast) for t in tickets]
        for future in as_completed(futures):
            if future.cancelled():
                continue
            result = future.result()
            results.append(result)
            if on_result:
                on_result(result)
            if stop and stop.is_set():
                for f in futures:
                    f.cancel()
    return results


def main() -> None:
    args = parse_args()
    tickets = load_tickets(args.limit)

    providers = httpx.get(f"{args.url}/playground/providers").json()
    if args.provider not in providers:
        raise SystemExit(f"Fournisseur inconnu : {args.provider} (disponibles : {', '.join(providers)})")

    skipped = 0
    if not args.tout:
        done_ids = already_analysed(args.url, args.provider, args.rapide)
        pending = [t for t in tickets if t["id"] not in done_ids]
        skipped = len(tickets) - len(pending)
        tickets = pending
    print(f"{len(tickets)} tickets à analyser avec {args.provider} ({providers[args.provider]}), "
          f"mode {'rapide' if args.rapide else 'complet'}, "
          f"{args.workers or DEFAULT_WORKERS.get(args.provider, 4)} appel(s) simultané(s)"
          + (f", {skipped} déjà analysé(s) ignoré(s) (--tout pour les refaire)" if skipped else "") + "\n")

    done = 0

    def show(result: dict) -> None:
        nonlocal done
        done += 1
        print(f"[{done}/{len(tickets)}] {result['id']} : {result['severity']}")

    start = time.perf_counter()
    results = run_analysis(args.url, args.provider, tickets, args.workers, on_result=show, fast=args.rapide)
    elapsed = time.perf_counter() - start

    counts = Counter(r["severity"] for r in results)
    print(f"\nRésultat ({len(results)} tickets, {elapsed:.0f} s) :")
    for severity in SEVERITIES + sorted(set(counts) - set(SEVERITIES)):
        print(f"  {severity:<13} {counts.get(severity, 0)}")

    errors = [r for r in results if r["severity"] == "ERREUR"]
    for r in errors[:5]:
        print(f"  Erreur {r['id']} : {r['error']}")

    if args.output:
        results.sort(key=lambda r: r["id"])
        args.output.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\nDétail enregistré dans {args.output}")


if __name__ == "__main__":
    main()
