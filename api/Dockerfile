# Image du backend de l'assistant SOC : API FastAPI seule (aucune interface).
# Contexte de build : la racine du projet (voir .dockerignore).
FROM python:3.12-slim

# uv, même version qu'en local
COPY --from=ghcr.io/astral-sh/uv:0.13.4 /uv /bin/uv

WORKDIR /app/api

# Dépendances d'abord : cette couche reste en cache tant que pyproject.toml / uv.lock ne changent pas
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY api/ ./
# Les tickets sont lus à côté de api/ (voir triage.py)
COPY data/ /app/data/

# Pas de .env dans l'image : les clés arrivent par les variables d'environnement du conteneur
ENV PATH="/app/api/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1

# /app/var : base SQLite (monté sur un volume Docker en prod). Créé ici avec le bon propriétaire :
# Docker copie ces droits dans un volume neuf au premier montage.
RUN useradd --create-home --uid 1000 app \
    && mkdir -p /app/var && chown app:app /app/var
USER app

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
