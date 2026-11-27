# Frontend de l'assistant SOC

Interface React (React 19, Vite 8, TypeScript), avec quatre écrans :

- **Chat :** dialogue avec un modèle (gemini, phi4, qwen), avec la mémoire des 3 derniers échanges.
- **Analyse des tickets :** analyse en lot de `data/tickets.json`, avec suivi en direct. Les tickets déjà analysés peuvent être ignorés.
- **Résultats :** les analyses enregistrées en base, filtrables, avec la réponse complète.
- **Statistiques :** chiffres clés, avancement, sévérités par modèle et par catégorie, faux positifs connus, accord entre modèles et vitesse (`GET /api/triage/stats`). Graphiques en CSS sans bibliothèque, chacun avec sa vue tableau.

Le frontend est une application à part : il ne communique avec le backend que par son API, sous **`/api`** (`/api/providers`, `/api/chat`, `/api/batch/...`, `/api/triage/...`). Le client typé est dans `src/api.ts`.

## Développement

L'API doit tourner sur http://127.0.0.1:8000 (`uv run uvicorn main:app --reload` dans `api/`).

```bash
npm install     # une seule fois
npm run dev     # http://127.0.0.1:5173, rechargement instantané
```

Vite relaie `/api` vers l'API locale (voir `vite.config.ts`). Le navigateur ne voit qu'un seul domaine, donc aucune configuration CORS n'est nécessaire.

Autres commandes :

```bash
npm run build   # vérification TypeScript puis compilation dans dist/
npm run lint    # oxlint
```

## Production

Le frontend a son propre conteneur :

- **`Dockerfile`** : compilation avec `node:24-slim`, puis service par `nginx:1.30.8-alpine`. Node ne reste pas dans l'image finale.
- **`nginx.conf`** : sert l'application et relaie `/api/` vers le conteneur du backend (`http://api:8000`, réseau Docker privé). Le délai d'attente est long (10 min) pour les modèles locaux, `index.html` n'est jamais mis en cache, et les fichiers de `/assets/` le sont pendant un an.

L'application est sur http://192.168.116.50/. Le backend n'est pas exposé : il n'est joignable que par le relais `/api`.

Pour déployer, lancer `terraform apply` dans `terraform/`. Une modification de `frontend/` ne reconstruit que l'image du frontend.
