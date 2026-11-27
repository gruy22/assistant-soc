"""Clients LLM : une fonction par fournisseur, toutes avec la même signature.

    fournisseur(prompt: str, system: str | None = None, history: list[Message] | None = None,
                max_tokens: int | None = None) -> str

Les routes peuvent ainsi changer de fournisseur sans modifier leur code.
Le prompt système SOC commun (llm/prompts.py) est toujours appliqué ; `system` ajoute
des instructions propres à l'appel, à la suite de ces règles.
`history` : messages précédents de la conversation ({"role": "user" | "assistant", "content": ...}),
du plus ancien au plus récent ; seuls les HISTORY_MAX_MESSAGES derniers sont envoyés.
`max_tokens` : coupe la réponse après ce nombre de tokens générés (aucune limite par défaut).
Les clés API sont lues dans les variables d'environnement (chargées depuis le .env racine).
"""

import os
import threading
import time
from collections.abc import Callable

import httpx
from google import genai
from google.genai import errors, types

from llm.prompts import SOC_SYSTEM_PROMPT

# Flash-Lite 3.5 : 3.1 trop souvent saturé (erreurs 503). Les modèles >= 3.6 ignorent la température.
GEMINI_MODEL = "gemini-3.5-flash-lite"
TEMPERATURE = 0.1
# Réflexion au minimum pour limiter les tokens de sortie
GEMINI_THINKING_LEVEL = types.ThinkingLevel.MINIMAL
# Quota de l'offre gratuite : 15 requêtes par minute et par modèle (au-delà : erreur 429).
# Tous les appels Gemini de l'API (chat, /triage, analyses en lot) partagent ce débit ;
# à augmenter avec GEMINI_RPM pour une offre payante.
GEMINI_RPM = max(1, int(os.getenv("GEMINI_RPM") or 15))
# Marge de 5 % : la fenêtre glissante de Google refuse parfois une requête pile à la limite
GEMINI_MIN_INTERVAL_S = 60 / GEMINI_RPM * 1.05
# 429 malgré la régulation (autre programme sur la même clé, quota journalier…) : nouvelle
# tentative après le délai indiqué par Google, sauf s'il dépasse GEMINI_MAX_RETRY_WAIT_S.
GEMINI_ATTEMPTS = 4
GEMINI_MAX_RETRY_WAIT_S = 60

# Modèles locaux servis par Ollama (télécharger avec : ollama pull <modèle>)
OLLAMA_MODEL = "phi4-mini"
# Qwen3.5 est un modèle à réflexion : elle est désactivée (« think »), sinon des centaines
# de tokens de réflexion seraient générés avant la réponse, très lent sur CPU.
QWEN_MODEL = "qwen3.5:4b"
OLLAMA_URL = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
# Exécution locale, parfois lente sur CPU
OLLAMA_TIMEOUT_S = 300
# Sous Windows, Ollama renvoie parfois 500 alors que la génération a réussi
# (« health resp: ... wsarecv: An existing connection was forcibly closed »), notamment juste
# après le chargement d'un modèle : on réessaie après une courte pause (une nouvelle tentative
# immédiate échouait aussi).
OLLAMA_ATTEMPTS = 3
OLLAMA_RETRY_DELAY_S = 2

# Mémoire de conversation courte : 3 derniers échanges (question + réponse)
HISTORY_MAX_MESSAGES = 6

Message = dict[str, str]

_gemini_client: genai.Client | None = None
# Les requêtes FastAPI tournent dans plusieurs threads : sans verrou, deux premiers appels
# simultanés créeraient chacun un client, et celui écrasé serait fermé en plein appel.
_gemini_lock = threading.Lock()
# Prochain créneau libre pour un appel Gemini (horloge monotone), partagé entre les threads
_gemini_next_slot = 0.0
_gemini_rate_lock = threading.Lock()


def _wait_gemini_slot() -> None:
    """Espace les appels Gemini d'au moins GEMINI_MIN_INTERVAL_S, tous threads confondus."""
    global _gemini_next_slot
    with _gemini_rate_lock:
        now = time.monotonic()
        slot = max(now, _gemini_next_slot)
        _gemini_next_slot = slot + GEMINI_MIN_INTERVAL_S
    time.sleep(slot - now)


def _gemini_retry_delay(exc: errors.APIError) -> float | None:
    """Délai conseillé par Google dans une erreur 429 (RetryInfo.retryDelay, ex. « 4.5s »)."""
    details = exc.details.get("error", {}).get("details", []) if isinstance(exc.details, dict) else []
    for detail in details:
        delay = str(detail.get("retryDelay", ""))
        if delay.endswith("s"):
            try:
                return float(delay[:-1])
            except ValueError:
                return None
    return None


def _get_gemini_client() -> genai.Client:
    """Crée le client Gemini au premier appel, puis le réutilise."""
    global _gemini_client
    with _gemini_lock:
        if _gemini_client is None:
            api_key = os.getenv("GEMINI_API_KEY")
            if not api_key:
                raise RuntimeError("GEMINI_API_KEY absente : l'ajouter dans le .env à la racine du projet.")
            # Clé passée explicitement : le SDK donnerait sinon la priorité à GOOGLE_API_KEY
            _gemini_client = genai.Client(api_key=api_key)
    return _gemini_client


def _build_system(system: str | None) -> str:
    """Règles SOC communes, suivies des instructions propres à l'appel s'il y en a."""
    if not system:
        return SOC_SYSTEM_PROMPT
    return f"{SOC_SYSTEM_PROMPT}\n# Instructions supplémentaires\n{system}"


def _recent(history: list[Message] | None) -> list[Message]:
    """Derniers messages de la conversation, dans la limite de HISTORY_MAX_MESSAGES."""
    return (history or [])[-HISTORY_MAX_MESSAGES:]


def gemini(
    prompt: str, system: str | None = None, history: list[Message] | None = None, max_tokens: int | None = None
) -> str:
    """Envoie le prompt à Gemini et renvoie la réponse texte."""
    # Gemini nomme « model » le rôle de l'assistant
    contents = [
        types.Content(role="user" if m["role"] == "user" else "model", parts=[types.Part(text=m["content"])])
        for m in _recent(history)
    ]
    contents.append(types.Content(role="user", parts=[types.Part(text=prompt)]))
    config = types.GenerateContentConfig(
        system_instruction=_build_system(system),
        temperature=TEMPERATURE,
        thinking_config=types.ThinkingConfig(thinking_level=GEMINI_THINKING_LEVEL),
        max_output_tokens=max_tokens,
    )
    for attempt in range(1, GEMINI_ATTEMPTS + 1):
        _wait_gemini_slot()
        try:
            response = _get_gemini_client().models.generate_content(model=GEMINI_MODEL, contents=contents, config=config)
            return response.text or ""
        except errors.APIError as exc:
            if exc.code != 429 or attempt == GEMINI_ATTEMPTS:
                raise
            delay = _gemini_retry_delay(exc) or GEMINI_MIN_INTERVAL_S
            # Délai trop long : quota journalier probablement épuisé, inutile d'attendre
            if delay > GEMINI_MAX_RETRY_WAIT_S:
                raise RuntimeError(
                    f"Quota Gemini épuisé : Google demande d'attendre {delay:.0f} s (quota journalier ?)"
                ) from exc
            time.sleep(delay)
    raise AssertionError("inaccessible")


def ollama(
    prompt: str, system: str | None = None, history: list[Message] | None = None, max_tokens: int | None = None
) -> str:
    """Envoie le prompt au modèle local phi4-mini (Ollama) et renvoie la réponse texte."""
    return _ollama_chat(OLLAMA_MODEL, prompt, system, history, max_tokens)


def qwen(
    prompt: str, system: str | None = None, history: list[Message] | None = None, max_tokens: int | None = None
) -> str:
    """Envoie le prompt au modèle local Qwen3.5 (Ollama), réflexion désactivée."""
    return _ollama_chat(QWEN_MODEL, prompt, system, history, max_tokens, think=False)


def _ollama_chat(
    model: str,
    prompt: str,
    system: str | None,
    history: list[Message] | None,
    max_tokens: int | None,
    think: bool | None = None,
) -> str:
    """Appel commun à l'API Ollama /api/chat, avec nouvelle tentative sur les erreurs 5xx."""
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": _build_system(system)},
            *_recent(history),
            {"role": "user", "content": prompt},
        ],
        "stream": False,
        # num_predict = -1 : pas de limite
        "options": {"temperature": TEMPERATURE, "num_predict": max_tokens or -1},
    }
    # Uniquement pour les modèles à réflexion : Ollama refuse « think » sur les autres
    if think is not None:
        payload["think"] = think
    for attempt in range(1, OLLAMA_ATTEMPTS + 1):
        response = httpx.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=OLLAMA_TIMEOUT_S)
        if response.status_code < 500 or attempt == OLLAMA_ATTEMPTS:
            break
        time.sleep(OLLAMA_RETRY_DELAY_S)
    if response.is_error:
        raise RuntimeError(f"Ollama a répondu {response.status_code} : {_ollama_error(response)}")
    return response.json()["message"]["content"]


def _ollama_error(response: httpx.Response) -> str:
    """Message d'erreur renvoyé par Ollama (champ « error » du JSON), sinon le texte brut."""
    try:
        return response.json()["error"]
    except (ValueError, KeyError, TypeError):
        return response.text or response.reason_phrase


# Fournisseurs disponibles : nom -> (fonction, modèle)
PROVIDERS: dict[str, tuple[Callable[[str, str | None, list[Message] | None, int | None], str], str]] = {
    "gemini": (gemini, GEMINI_MODEL),
    "phi4": (ollama, OLLAMA_MODEL),
    "qwen": (qwen, QWEN_MODEL),
}

# Où tourne chaque fournisseur : « cloud » (service externe) ou « local » (Ollama)
PROVIDER_KINDS = {"gemini": "cloud", "phi4": "local", "qwen": "local"}


def provider_status() -> dict[str, dict]:
    """Disponibilité de chaque fournisseur, sans appel facturé ni génération : clé Gemini présente,
    Ollama joignable et modèle téléchargé (GET /api/tags, 2 s max)."""
    try:
        tags = httpx.get(f"{OLLAMA_URL}/api/tags", timeout=2).raise_for_status().json()
        local_models = {m["name"] for m in tags.get("models", [])}
        ollama_error = None
    except (httpx.HTTPError, ValueError) as exc:
        local_models, ollama_error = set(), f"Ollama ne répond pas ({type(exc).__name__})"

    status = {}
    for name, (_, model) in PROVIDERS.items():
        if PROVIDER_KINDS.get(name) == "local":
            # Ollama nomme « phi4-mini:latest » un modèle demandé sous le nom « phi4-mini »
            available = model in local_models or f"{model}:latest" in local_models
            detail = ollama_error or (None if available else f"Modèle {model} non téléchargé dans Ollama")
        else:
            available = bool(os.getenv("GEMINI_API_KEY"))
            detail = None if available else "Clé GEMINI_API_KEY absente"
        status[name] = {"model": model, "kind": PROVIDER_KINDS.get(name, "cloud"), "available": available, "detail": detail}
    return status
