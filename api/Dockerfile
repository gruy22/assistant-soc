# Image de l'assistant SOC : API FastAPI + frontend React compilé, servi par FastAPI.
# Contexte de build : la racine du projet (voir .dockerignore).

# --- Étape 1 : compilation du frontend (Node n'est pas gardé dans l'image finale) ---
FROM node:24-slim AS frontend

WORKDIR /frontend
# Dépendances d'abord : cette couche reste en cache tant que package*.json ne changent pas
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- Étape 2 : API Python ---
FROM python:3.12-slim

# uv, même version qu'en local
COPY --from=ghcr.io/astral-sh/uv:0.13.4 /uv /bin/uv

WORKDIR /app/api

# Dépendances d'abord : cette couche reste en cache tant que pyproject.toml / uv.lock ne changent pas
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY api/ ./
# Les scripts lisent data/ à côté de api/ (voir triage.py)
COPY data/ /app/data/
# main.py sert frontend/dist à la racine du site
COPY --from=frontend /frontend/dist /app/frontend/dist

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
