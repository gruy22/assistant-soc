"""Endpoints /api/providers et /api/chat : modèles disponibles et dialogue avec un modèle."""

import time
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from llm.clients import PROVIDERS, provider_status

router = APIRouter(prefix="/api", tags=["chat"])


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    provider: str
    prompt: str = Field(min_length=1)
    # Instructions ajoutées à la suite du prompt système SOC (qui reste toujours appliqué)
    system: str | None = None
    # Limite de tokens générés
    max_tokens: int | None = Field(default=None, ge=1)
    # Messages précédents de la conversation ; les clients LLM n'en gardent que les derniers
    history: list[ChatMessage] = []


class ChatResponse(BaseModel):
    provider: str
    model: str
    answer: str
    duration_s: float


@router.get("/providers")
def providers() -> dict[str, str]:
    """Fournisseurs disponibles et modèle utilisé par chacun."""
    return {name: model for name, (_, model) in PROVIDERS.items()}


@router.get("/providers/status")
def providers_status() -> dict[str, dict]:
    """Disponibilité de chaque fournisseur : {model, kind (cloud | local), available, detail}."""
    return provider_status()


@router.post("/chat")
def chat(request: ChatRequest) -> ChatResponse:
    """Envoie le message au fournisseur choisi (avec la mémoire de conversation) et renvoie sa réponse."""
    if request.provider not in PROVIDERS:
        raise HTTPException(400, f"Fournisseur inconnu : {request.provider}")
    call, model = PROVIDERS[request.provider]
    start = time.perf_counter()
    try:
        answer = call(request.prompt, request.system, [m.model_dump() for m in request.history], request.max_tokens)
    except Exception as exc:
        raise HTTPException(502, f"Erreur {request.provider} : {type(exc).__name__} : {exc}") from exc
    return ChatResponse(
        provider=request.provider,
        model=model,
        answer=answer,
        duration_s=round(time.perf_counter() - start, 1),
    )
