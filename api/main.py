"""Point d'entrée de l'application FastAPI de l'assistant SOC."""

import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Le .env est à la racine du projet (un niveau au-dessus de api/)
ENV_FILE = PROJECT_ROOT / ".env"
load_dotenv(ENV_FILE)

# Build du frontend React (npm run build). En dev, l'interface est servie par Vite (port 5173).
FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST") or PROJECT_ROOT / "frontend" / "dist")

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


# En dernier : les routes de l'API ci-dessus restent prioritaires sur les fichiers du frontend
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
