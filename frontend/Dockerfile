# Image du frontend de l'assistant SOC : application React compilée, servie par nginx, qui relaie
# /api vers le conteneur du backend (voir nginx.conf). Contexte de build : ce dossier (frontend/).

# --- Étape 1 : compilation (Node n'est pas gardé dans l'image finale) ---
FROM node:24-slim AS build

WORKDIR /frontend
# Dépendances d'abord : cette couche reste en cache tant que package*.json ne changent pas
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . ./
RUN npm run build

# --- Étape 2 : service par nginx ---
FROM nginx:1.30.8-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /frontend/dist /usr/share/nginx/html

EXPOSE 80
