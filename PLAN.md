# Plan : base de données des tickets analysés

Statut : **validé avec SQLite** et réalisé le 27/11/2026. Vérifié en dev (3 tickets enregistrés, ignorés au 2e passage, refaits avec `--tout`, job du playground qui ignore les 3 et analyse les 2 suivants) et en prod (bases dev et prod séparées, analyses conservées après remplacement forcé du conteneur, `prevent_destroy` refuse la suppression du volume). Conséquence : `terraform destroy` complet est refusé ; pour retirer l'appli en gardant les données, cibler le conteneur et l'image (voir `terraform/README.md`).

Les plans précédents (API, LLM, playground, analyse en lot, VM, Terraform) sont réalisés et figurent dans l'historique git.

## Objectif

Enregistrer chaque analyse de ticket dans une base persistante, pour :
- savoir quels tickets ont déjà été analysés, par quel modèle, dans quel mode, avec quelle sévérité et quand ;
- **ne pas réanalyser** un ticket déjà traité quand on relance une analyse en lot ;
- retrouver les résultats après un redémarrage de l'API, un crash du PC ou un redéploiement.

Le dev (ton PC) et la prod (la VM) ont chacun leur propre base : elles ne se mélangent pas.

## Choix de la base : SQLite (proposé)

| | **SQLite (proposé)** | PostgreSQL |
|---|---|---|
| Principe | Un simple fichier, géré par Python, sans serveur | Un serveur de base de données en conteneur |
| Dev (Windows) | Rien à installer | Il faudrait Docker ou PostgreSQL sous Windows (non installés) |
| Prod (VM) | Fichier dans un **volume Docker** créé par Terraform, qui survit aux redéploiements | Un conteneur de plus dans Terraform, un mot de passe à gérer comme secret, plus de RAM dans une VM déjà juste |
| Usage concurrent | Suffisant ici : quelques écritures par seconde au maximum | Fait pour beaucoup d'utilisateurs simultanés |
| Dépendance | `sqlite3`, inclus dans Python | Pilote à ajouter |

SQLite suffit largement pour l'usage prévu, une équipe SOC de 2 personnes. Si le cours demande plus tard PostgreSQL, seul le module d'accès à la base changera.

## Étapes

### 1. Le module de base de données : `api/db.py`

Une table `analyses`, avec une ligne par analyse. L'historique est conservé : un ticket peut être analysé par plusieurs modèles, et réanalysé.

| Colonne | Contenu |
|---|---|
| `id` | identifiant de l'analyse |
| `ticket_id` | ex. `TKT-0042` |
| `provider`, `model` | ex. `phi4`, `phi4-mini` |
| `mode` | `rapide` ou `complet` |
| `severity` | HIGH, MEDIUM, LOW, INCERTITUDE, NON RECONNUE |
| `answer` | réponse complète du modèle |
| `duration_s` | durée de l'analyse |
| `analysed_at` | date et heure (UTC) |

- **Erreurs :** les appels en erreur ne sont **pas** enregistrés. Un ticket en erreur sera donc retenté à la prochaine analyse.
- **Emplacement :** variable d'environnement `DB_PATH`.
  - En dev, par défaut, `var/assistant-soc.db` à la racine du projet. Le dossier `var/` sera ignoré par git.
  - En prod, un volume Docker (voir étape 5).
- **Création :** la table est créée automatiquement au démarrage de l'API si elle n'existe pas.

### 2. L'analyse d'un ticket passe par l'API : `POST /triage`

Aujourd'hui, le script construit le prompt lui-même et appelle `/playground/ask`. L'API ne sait donc pas qu'il s'agit d'un ticket, et ne peut pas l'enregistrer.

- **Nouvel endpoint `POST /triage` :** il reçoit `{ticket_id, provider, mode}`, retrouve le ticket dans `data/tickets.json`, l'analyse, lit la sévérité, **enregistre le résultat** et le renvoie. Il correspond à l'endpoint `/triage` prévu dans l'architecture du projet.
- **Déplacement de la logique :** la construction du prompt, le mode rapide et la lecture de la sévérité passent du script vers l'API (`api/triage.py`). Le script et les boutons du playground appellent ensuite `/triage`.
- **Conséquence :** une analyse lancée en ligne de commande contre la VM est enregistrée dans la base de la VM, et une analyse lancée en local dans la base locale.

### 3. Consulter les résultats

- `GET /triage/summary` : nombre de tickets déjà analysés sur le total, et répartition par sévérité, pour chaque modèle et chaque mode.
- `GET /triage/analyses?ticket_id=…&provider=…` : le détail des analyses, filtrable.

### 4. Ne pas réanalyser

- **Analyse en lot (playground et script) :** une option « ignorer les tickets déjà analysés », **activée par défaut**. Un ticket est considéré comme déjà analysé s'il a une analyse réussie **pour le même modèle et le même mode**.
- **Script :** option `--tout` pour forcer la réanalyse.
- **Playground :** une case à cocher par carte, et l'affichage « déjà analysés : X / 500 », lu dans la base.

### 5. Prod : persistance dans la VM (Terraform)

- **Volume Docker :** un `docker_volume` `assistant-soc-data` est monté dans le conteneur, avec `DB_PATH` qui pointe dessus. Le conteneur est remplacé à chaque déploiement, mais **le volume est conservé**, et avec lui les analyses.
- **Protection :** `prevent_destroy` sur le volume, pour qu'un `terraform destroy` ne supprime pas les données par erreur.
- **Image :** `.dockerignore` exclut `var/` et `*.db`, pour qu'aucune base de dev n'entre dans l'image.

### 6. Vérifications

- Analyser 3 tickets, relancer et constater que les 3 sont ignorés. Avec `--tout`, ils sont réanalysés.
- Redémarrer l'API et retrouver les résultats.
- Dans la VM, après un redéploiement par `terraform apply`, les analyses sont toujours là.
- Les bases de dev et de prod sont bien séparées.

### 7. Finaliser

- Mettre à jour `CLAUDE.md` et `terraform/README.md`.
- Pas de commit automatique : il sera proposé à la fin.
