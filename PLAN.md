# Plan : frontend React (dernière version)

Statut : **validé avec les choix proposés** (TypeScript, build servi par FastAPI, ancienne page supprimée) et réalisé le 27/11/2026. Vérifié en dev (chat avec mémoire, analyse de 6 tickets, résultats filtrés, affichage mobile) et en prod (http://192.168.116.50:8000/, analyses existantes conservées, pas de Node dans l'image finale). Correctif découvert en route : le relais de Vite doit utiliser des connexions keep-alive, sinon uvicorn sous Windows coupe environ une connexion sur deux.

Les plans précédents (API, LLM, playground, analyse en lot, VM, Terraform, base SQLite) sont réalisés et figurent dans l'historique git.

## Objectif

Remplacer la page HTML du playground (`api/static/playground.html`, environ 350 lignes de HTML et de JavaScript dans un seul fichier) par une application **React** dans `frontend/`. Elle reprend toutes les fonctions actuelles et ajoute la consultation de la base des analyses.

## Versions (au 27/11/2026)

| Outil | Version |
|---|---|
| React / React DOM | **19.3.1** (dernière, 14/10/2026) |
| Vite (outil de build et serveur de dev) | 8.4.0 |
| Plugin React pour Vite | 6.3.0 |
| TypeScript | 7.0.2 |
| Node.js installé | 24.16.0 (compatible) |

Le projet est créé avec le générateur officiel de Vite (`npm create vite@latest`, modèle `react-ts`), puis les versions sont vérifiées.

## Fonctions de l'application

| Écran | Contenu |
|---|---|
| **Chat** | Choix du modèle (gemini, phi4, qwen), mémoire des 3 derniers échanges, bouton « Effacer », durée et modèle sous chaque réponse : comme aujourd'hui |
| **Analyse des tickets** | Une carte par modèle : mode rapide ou complet, nombre de tickets, « ignorer les déjà analysés », lancement et arrêt, progression, temps restant, compteurs par sévérité, « En base : X / 500 » : comme aujourd'hui |
| **Résultats** (nouveau) | Tableau des analyses enregistrées en base, filtrable par ticket, modèle et mode, avec la réponse complète en détail (`GET /triage/analyses`) |

L'API ne change pas : le frontend utilise les endpoints existants (`/playground/providers`, `/playground/ask`, `/playground/analysis`, `/triage/...`).

## Organisation du code (`frontend/`)

```
frontend/
├── package.json, package-lock.json, vite.config.ts, tsconfig*.json, index.html
└── src/
    ├── main.tsx, App.tsx       navigation entre les trois écrans
    ├── api.ts                  appels à l'API, typés
    ├── components/             Chat, AnalysisPanel, JobCard, ResultsTable…
    └── styles.css              thème clair et sombre, repris du playground actuel
```

- **Pas de bibliothèque d'interface** (ni Tailwind ni bibliothèque de composants) : du CSS simple, comme aujourd'hui.
- **Pas de routeur :** la navigation entre les trois écrans se fait par onglets.

## Dev et prod

### Dev (ton PC)

- `npm run dev` dans `frontend/` lance Vite sur http://127.0.0.1:5173, avec rechargement instantané.
- Vite **relaie les appels `/playground` et `/triage` vers l'API locale** (`127.0.0.1:8000`) : un seul domaine vu du navigateur, donc aucune configuration CORS à ajouter.

### Prod (la VM)

- **Le même conteneur sert l'API et l'application React.**
- Le `Dockerfile` gagne une étape de build Node : elle compile le frontend, puis FastAPI sert les fichiers compilés à la racine `/`.
- Une seule URL : http://192.168.116.50:8000/
- Terraform ne change pas, à part l'empreinte des sources, qui inclut `frontend/` pour que chaque modification du frontend déclenche un redéploiement.
- `.dockerignore` laisse entrer `frontend/`, sans `node_modules/` ni `dist/`.

### Git

- `node_modules/` et `dist/` sont déjà ignorés.
- `package-lock.json` est commité pour figer les versions.

## Étapes

1. Créer le projet Vite + React + TypeScript dans `frontend/`, vérifier les versions et installer les dépendances.
2. Écrire le client d'API typé et les trois écrans, en reprenant le comportement et le style du playground actuel.
3. Configurer le relais de Vite vers l'API, puis tester en dev dans le navigateur : chat avec les 3 modèles, analyse en lot, résultats.
4. Servir le build depuis FastAPI, mettre à jour le Dockerfile en build multi-étapes, `.dockerignore` et l'empreinte Terraform.
5. Retirer l'ancienne page `api/static/playground.html`. L'adresse `/playground` redirige vers `/`.
6. `terraform apply`, puis vérifier en prod : http://192.168.116.50:8000/
7. Mettre à jour `CLAUDE.md` et `terraform/README.md`. Pas de commit automatique : il sera proposé à la fin.

## Choix proposés (à valider)

| Question | Proposition | Alternative |
|---|---|---|
| Langage | **TypeScript** : erreurs détectées avant l'exécution, appels d'API typés | JavaScript, plus court mais sans vérification |
| Service en prod | **FastAPI sert le build** : un seul conteneur, une seule URL, rien à changer côté sécurité | Un conteneur nginx séparé : plus classique pour une grosse application, mais une ressource de plus dans Terraform et une configuration CORS ou de proxy |
| Ancienne page HTML | **Supprimée** une fois l'application React équivalente vérifiée | Gardée en parallèle sur `/playground` |
