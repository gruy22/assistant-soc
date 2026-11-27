# Frontend de l'assistant SOC

Interface React (React 19, Vite 8, TypeScript), identité « poste de veille de nuit » : bleu nuit, un seul accent ambre, polices Schibsted Grotesk (titres) et IBM Plex Sans (texte), thème sombre par défaut avec un thème clair. Navigation latérale (barre d'onglets en bas sur téléphone) et quatre écrans :

- **Tri** (accueil) : le nombre de tickets graves à traiter, le lancement d'un tri en lot (modèle, profondeur « Sévérité seule » ou « Analyse détaillée », nombre de tickets, tickets déjà triés passés) avec suivi en direct, et la liste « À traiter en priorité ».
- **Assistant** : dialogue avec un modèle (gemini, phi4, qwen), trois exemples d'alertes, mémoire des 3 derniers échanges.
- **Historique** : toutes les analyses enregistrées, filtrables par ticket, modèle, profondeur et sévérité.
- **Tableau de bord** (`GET /api/triage/stats`) : une phrase de synthèse, puis trois questions. « Quel modèle croire ? » : une fiche par modèle avec un anneau des sévérités. « Quels incidents sont graves ? » : tableau de la part classée HIGH par catégorie, une colonne par modèle, avec un verdict d'accord entre modèles. « Où les modèles ne sont-ils pas d'accord ? » : jauge d'accord et tickets à revoir, cliquables. Chaque modèle garde la même couleur partout. Graphiques en CSS sans bibliothèque, chacun avec sa vue tableau.

Un clic sur un ticket (Tri, Historique) ouvre un panneau latéral avec son contenu et toutes ses analyses (Échap pour fermer). La barre latérale affiche l'état des modèles (`GET /api/providers/status`, toutes les 30 s).

Animations discrètes avec Motion (`motion/react`, chargé allégé avec `LazyMotion`) : navigation, ouverture des écrans et du panneau de détail, messages, chiffres qui défilent. Rien ne bouge si le système demande moins d'animations.

Fichiers clés : `src/motion.ts` (réglages communs des animations), `src/styles.css` (jetons de couleur, typographie, composants), `src/labels.ts` (libellés lisibles et messages d'erreur), `src/appContext.ts` (fournisseurs, tickets, ouverture du détail), `components/Icon.tsx` (icônes SVG en ligne).

Le frontend est une application à part : il ne communique avec le backend que par son API, sous **`/api`** (`/api/providers`, `/api/chat`, `/api/batch/...`, `/api/triage/...`, `/api/tickets`). Le client typé est dans `src/api.ts`.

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
