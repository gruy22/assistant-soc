"""Point d'entrée de l'application FastAPI de l'assistant SOC."""

from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI

# Le .env est à la racine du projet (un niveau au-dessus de api/)
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_FILE)

# Importé après load_dotenv : les clients LLM et la base lisent les variables d'environnement
import db  # noqa: E402
from routers import playground, triage  # noqa: E402

db.init_db()

app = FastAPI(title="Assistant SOC")
app.include_router(playground.router)
app.include_router(triage.router)


@app.get("/health")
def health() -> dict[str, str]:
    """Vérifie que l'API répond."""
    return {"status": "ok"}
