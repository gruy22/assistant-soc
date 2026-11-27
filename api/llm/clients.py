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
from google.genai import types

from llm.prompts import SOC_SYSTEM_PROMPT

# Flash-Lite 3.5 : 3.1 trop souvent saturé (erreurs 503). Les modèles >= 3.6 ignorent la température.
GEMINI_MODEL = "gemini-3.5-flash-lite"
TEMPERATURE = 0.1
# Réflexion au minimum pour limiter les tokens de sortie
GEMINI_THINKING_LEVEL = types.ThinkingLevel.MINIMAL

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
    response = _get_gemini_client().models.generate_content(
        model=GEMINI_MODEL,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=_build_system(system),
            temperature=TEMPERATURE,
            thinking_config=types.ThinkingConfig(thinking_level=GEMINI_THINKING_LEVEL),
            max_output_tokens=max_tokens,
        ),
    )
    return response.text or ""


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
