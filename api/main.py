"""Point d'entrée de l'API FastAPI de l'assistant SOC.

Backend = API seule : toutes les routes sont sous /api et répondent en JSON. L'interface est un
projet à part (frontend/), servie par son propre serveur (Vite en dev, nginx en prod) qui relaie /api.
"""

from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI

# Le .env est à la racine du projet (un niveau au-dessus de api/)
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_FILE)

# Importé après load_dotenv : les clients LLM et la base lisent les variables d'environnement
import db  # noqa: E402
from routers import batch, chat, tickets, triage  # noqa: E402

db.init_db()

app = FastAPI(
    title="Assistant SOC",
    # Documentation sous /api aussi : elle passe par le même relais que l'API
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)
app.include_router(chat.router)
app.include_router(batch.router)
app.include_router(triage.router)
app.include_router(tickets.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    """Vérifie que l'API répond."""
    return {"status": "ok"}
