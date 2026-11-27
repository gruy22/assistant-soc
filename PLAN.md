# Plan : séparer le backend (API seule) et le frontend

Statut : **validé avec les choix proposés** (préfixe `/api`, port 80, backend non exposé) et **réalisé** le 27/11/2026. Vérifié : en dev (anciennes routes en 404, script, lot dans le backend, les quatre écrans via Vite, chat) et en prod (nginx sert l'application et relaie `/api`, ancien port 8000 refusé, 54 analyses conservées, lot de 6 tickets sans erreur, réponse qwen de 28 s via le relais, `plan` sans changement, une modification d'un seul côté ne reconstruit que ce côté, remplacement de l'API sans redémarrer nginx). Limite du dernier test : Docker a réattribué la même IP à l'API ; le cas d'une IP différente repose sur le `resolver` de nginx.conf.

Les plans précédents (API, LLM, VM, Terraform, base SQLite, frontend React, statistiques, quota Gemini) sont réalisés et figurent dans l'historique git.

## Objectif

- **Backend = API seule :** il ne répond qu'en JSON, ne sert aucun fichier d'interface et ne contient rien du frontend, ni Node, ni build, ni redirection vers une page.
- **Frontend = application à part :** son propre conteneur, qui n'utilise que l'API.
- **Entre les deux, un contrat clair :** toutes les routes de l'API sous le préfixe **`/api`**.

## Situation actuelle

| Où | Ce qui mélange backend et frontend |
|---|---|
| `api/main.py` | FastAPI sert le build React à la racine `/` (`StaticFiles`) |
| `api/Dockerfile` | une étape Node compile le frontend et le met dans l'image du backend |
| `api/routers/playground.py` | `GET /playground` redirige vers l'interface |
| Analyse en lot | le backend **s'appelle lui-même en HTTP** à l'adresse utilisée par le navigateur ; derrière un relais, ce serait l'adresse du frontend |
| Terraform | un seul conteneur pour les deux |
| Routes | `/playground/...` est un nom d'écran, pas un nom d'API |

## Architecture cible

```
Navigateur ──► http://192.168.116.50/              (port 80 de la VM)
                 │
                 ▼
     conteneur « frontend » : nginx
       ├── /        → fichiers React compilés
       └── /api/... → relais vers le conteneur « api »
                 │  réseau Docker privé (non exposé)
                 ▼
     conteneur « api » : FastAPI, JSON uniquement
       ├── volume assistant-soc-data (base SQLite)
       └── Gemini (Internet), Ollama (Windows, 192.168.116.1)
```

- **Un seul conteneur exposé, le frontend.** Le backend n'est joignable que par le réseau Docker interne, donc plus directement depuis l'extérieur.
- **Pas de CORS :** nginx relaie `/api`, et le navigateur ne voit qu'une seule adresse, comme en dev avec le relais de Vite.

## Contrat d'API : routes renommées sous `/api`

| Aujourd'hui | Demain | Rôle |
|---|---|---|
| `GET /health` | `GET /api/health` | état de l'API |
| `GET /playground/providers` | `GET /api/providers` | modèles disponibles |
| `POST /playground/ask` | `POST /api/chat` | message de chat, avec mémoire (c'est le `/chat` prévu dans l'architecture du projet) |
| `GET /playground/analysis` | `GET /api/batch` | état des analyses en lot |
| `POST /playground/analysis/{p}/start` | `POST /api/batch/{p}/start` | lancer une analyse en lot |
| `POST /playground/analysis/{p}/stop` | `POST /api/batch/{p}/stop` | l'arrêter |
| `POST /triage` | `POST /api/triage` | analyser un ticket (enregistré en base) |
| `GET /triage/summary`, `/analysed`, `/analyses`, `/stats` | `GET /api/triage/...` | consultation |
| `/docs`, `/openapi.json` | `/api/docs`, `/api/openapi.json` | documentation interactive, joignable via le frontend |
| `GET /playground` (redirection) | supprimée | rôle de frontend |

Le nom « playground » disparaît du backend : `routers/playground.py` est découpé en `routers/chat.py` (fournisseurs et chat) et `routers/batch.py` (analyses en lot).

## Étapes

### 1. Backend : API seule

- `main.py` : retirer `StaticFiles` et `FRONTEND_DIST`, préfixer toutes les routes par `/api`, et placer la documentation sur `/api/docs`.
- Découper `routers/playground.py` en `chat.py` et `batch.py`, et supprimer la redirection.
- **L'analyse en lot appelle directement l'analyse des tickets** (`triage.analyse_ticket`) dans le processus, au lieu de s'appeler elle-même en HTTP. Le problème d'adresse disparaît, et on économise un aller-retour réseau.
- Le script `analyse_tickets.py` reste un client HTTP de l'API, sur les nouvelles routes `/api/...`.
- `api/Dockerfile` : Python uniquement, sans étape Node.
- `.dockerignore` à la racine : `api/` et `data/` seulement, plus `frontend/`.

### 2. Frontend : application à part

- `src/api.ts` : les nouvelles routes `/api/...`.
- `vite.config.ts` : un seul relais, `/api`, vers l'API locale, avec le même réglage keep-alive.
- Nouveau `frontend/Dockerfile` en deux étapes : compilation avec `node:24-slim`, puis service par **`nginx:1.30.8-alpine`**, la dernière version stable au 27/11/2026.
- Nouveau `frontend/nginx.conf` :
  - sert les fichiers compilés ;
  - relaie `/api/` vers `http://api:8000`, avec un délai d'attente long (10 min), car les appels aux modèles locaux sont lents ;
  - met en cache longtemps les fichiers à nom versionné (`/assets/`), mais jamais `index.html`.
- Nouveau `frontend/.dockerignore` : exclut `node_modules/` et `dist/`.

### 3. Terraform : deux images, deux conteneurs

- Un `docker_network` privé, `assistant-soc`.
- **api** : image construite depuis la racine (`api/Dockerfile`), **aucun port publié**, branchée au réseau sous le nom `api`, avec le volume de la base et les mêmes variables d'environnement.
- **frontend** : image construite depuis `frontend/`, port publié sur la VM (variable `app_port`, voir ci-dessous), qui démarre après l'api.
- **Une empreinte par partie :** modifier le frontend ne reconstruit que le frontend, et inversement.
- Healthchecks : Python pour l'api, `wget` pour nginx.
- Sorties : `app_url` et `docs_url` (`/api/docs`).
- Le volume de la base, protégé par `prevent_destroy`, est conservé tel quel.

### 4. Vérifications

- **En dev :** l'API répond sur `/api/...` et plus rien sur `/`. Le frontend Vite fonctionne : chat, analyse en lot, résultats, statistiques. Le script `analyse_tickets.py` fonctionne.
- **En prod :**
  - l'interface est servie par nginx et l'API passe par le relais ;
  - le backend **n'est pas joignable directement** depuis Windows ;
  - une analyse en lot fonctionne ;
  - les analyses déjà en base sont conservées ;
  - un appel lent au modèle local passe sans coupure du relais ;
  - un `terraform plan` sans modification ne change rien ;
  - modifier un seul côté ne reconstruit que ce côté.

### 5. Finaliser

- Mettre à jour `CLAUDE.md`, `terraform/README.md` et `frontend/README.md`.
- Pas de commit automatique : il sera proposé à la fin.

## Choix proposés (à valider)

| Question | Proposition | Alternative |
|---|---|---|
| Routes | **Préfixe `/api` et noms d'API** (`/api/chat`, `/api/batch`…) : contrat clair, un seul chemin à relayer | Garder les noms actuels : moins de changements, mais « playground » reste dans le backend |
| Adresse de l'application en prod | **Port 80** : http://192.168.116.50/ (variable `app_port`) | Garder le port 8000 : http://192.168.116.50:8000/ |
| Accès direct au backend | **Aucun port publié** : uniquement via le relais `/api` du frontend | Le publier aussi, par exemple sur 8001, pour des tests directs |

Dans tous les cas, le script `analyse_tickets.py` reste utilisable contre la prod en passant par le frontend (`--url http://192.168.116.50`).
