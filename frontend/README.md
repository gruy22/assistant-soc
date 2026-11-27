# Frontend de l'assistant SOC

Interface React (React 19, Vite 8, TypeScript), avec quatre écrans :

- **Chat :** dialogue avec un modèle (gemini, phi4, qwen), avec la mémoire des 3 derniers échanges.
- **Analyse des tickets :** analyse en lot de `data/tickets.json`, avec suivi en direct. Les tickets déjà analysés peuvent être ignorés.
- **Résultats :** les analyses enregistrées en base, filtrables, avec la réponse complète.
- **Statistiques :** chiffres clés, avancement, sévérités par modèle et par catégorie, faux positifs connus, accord entre modèles et vitesse (`GET /triage/stats`). Graphiques en CSS sans bibliothèque, chacun avec sa vue tableau.

Le frontend n'utilise que l'API FastAPI du projet : `/playground/...` et `/triage/...`.

## Développement

L'API doit tourner sur http://127.0.0.1:8000 (`uv run uvicorn main:app --reload` dans `api/`).

```bash
npm install     # une seule fois
npm run dev     # http://127.0.0.1:5173, rechargement instantané
```

Vite relaie `/playground`, `/triage` et `/health` vers l'API locale (voir `vite.config.ts`). Le navigateur ne voit qu'un seul domaine, donc aucune configuration CORS n'est nécessaire.

Autres commandes :

```bash
npm run build   # vérification TypeScript puis compilation dans dist/
npm run lint    # oxlint
```

## Production

Le `Dockerfile` (`api/Dockerfile`) compile le frontend dans une première étape, puis FastAPI sert `dist/` à la racine du site. L'API et l'interface ont la même adresse : http://192.168.116.50:8000/

Pour déployer, lancer `terraform apply` dans `terraform/` : toute modification de `frontend/` déclenche un redéploiement.
