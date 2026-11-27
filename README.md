<div align="center">

# Assistant SOC

**Un assistant IA qui trie les alertes de sécurité, les explique et propose quoi faire.**

Pensé pour un SOC de PME : 500 postes, Active Directory et Linux, une équipe de deux analystes.

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-conteneurs-2496ED?logo=docker&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-déploiement-7B42BC?logo=terraform&logoColor=white)

![Écran Tri : les tickets graves à traiter en priorité](docs/screenshots/tri.png)

</div>

## Sommaire

- [Pourquoi](#pourquoi)
- [Fonctionnalités](#fonctionnalités)
- [Aperçu](#aperçu)
- [Architecture](#architecture)
- [Démarrage rapide](#démarrage-rapide)
- [Déploiement](#déploiement)
- [API](#api)
- [Analyse en ligne de commande](#analyse-en-ligne-de-commande)
- [Sécurité](#sécurité)
- [Structure du dépôt](#structure-du-dépôt)
- [Feuille de route](#feuille-de-route)

## Pourquoi

Une petite équipe SOC reçoit plus d'alertes qu'elle ne peut en lire. L'assistant fait un premier passage sur chaque ticket : il donne une **sévérité** (HIGH, MEDIUM ou LOW), l'**explique en deux phrases** et propose **trois actions au plus**. S'il n'est pas sûr, il répond « incertitude » au lieu d'inventer.

Les analystes voient d'abord ce qui est grave, et le tableau de bord leur dit **quel modèle croire** : plusieurs modèles, dans le cloud et en local, trient les mêmes tickets et sont comparés sur des fausses alertes connues.

## Fonctionnalités

| Écran | Ce qu'il fait |
|---|---|
| **Tri** | Le nombre de tickets graves à traiter, le lancement d'un tri en lot avec suivi en direct, et la liste « À traiter en priorité ». Les tickets déjà triés peuvent être passés. |
| **Assistant** | Une conversation avec le modèle choisi, sur une alerte décrite ou collée. Il se souvient des trois derniers échanges. |
| **Historique** | Toutes les analyses enregistrées, filtrables par ticket, modèle, profondeur et sévérité. |
| **Tableau de bord** | Une synthèse calculée, puis trois questions : quel modèle croire, quels incidents sont graves, où les modèles ne sont pas d'accord. |

Et aussi :

- **Trois modèles interchangeables** : Google Gemini (`gemini-3.5-flash-lite`, cloud), `phi4-mini` et `qwen3.5:4b` (locaux, via Ollama). L'état de chaque modèle est affiché en direct.
- **Deux profondeurs d'analyse** : « Sévérité seule » (quelques secondes par ticket) ou « Analyse détaillée » (sévérité, explication et actions).
- **Mémoire des analyses** : chaque analyse réussie est enregistrée dans une base SQLite. Un ticket déjà trié n'est pas refait, sauf si on le demande.
- **Détail d'un ticket** : un clic ouvre son contenu et toutes ses analyses, par tous les modèles.
- **Interface soignée** : thèmes sombre et clair, utilisable au clavier et sur téléphone, couleurs de sévérité et de modèles vérifiées pour les daltoniens, animations discrètes coupées si le système demande moins d'animations.

## Aperçu

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/tableau-de-bord.png" alt="Tableau de bord : synthèse, fiches modèle et accord entre modèles"></td>
    <td width="50%"><img src="docs/screenshots/detail-ticket.png" alt="Détail d'un ticket et analyses de plusieurs modèles"></td>
  </tr>
  <tr>
    <td align="center"><b>Tableau de bord</b> : quel modèle croire</td>
    <td align="center"><b>Détail d'un ticket</b> : les analyses de chaque modèle</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/assistant.png" alt="Assistant en thème clair"></td>
    <td width="50%"><img src="docs/screenshots/historique.png" alt="Historique des analyses en thème clair"></td>
  </tr>
  <tr>
    <td align="center"><b>Assistant</b> (thème clair)</td>
    <td align="center"><b>Historique</b> (thème clair)</td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
    U([Analyste]) -->|navigateur| F

    subgraph VM["VM Debian 13 (Docker)"]
        F["frontend<br/>nginx + React<br/>port 80"] -->|/api| A["api<br/>FastAPI<br/>non exposé"]
        A --> DB[("SQLite<br/>volume persistant")]
    end

    A -->|HTTPS| G["Google Gemini"]
    A -->|réseau VMware privé| O["Ollama sur le poste hôte<br/>phi4-mini, qwen3.5:4b"]
```

- **Le frontend** est une application React compilée, servie par nginx. nginx relaie `/api` vers le backend sur un réseau Docker privé : **seul le frontend est exposé**.
- **Le backend** est une API JSON (FastAPI). Il n'expose aucune interface et n'est joignable que par ce relais.
- **Les modèles locaux** tournent sur le poste hôte avec Ollama, ouvert uniquement au réseau privé de la VM.
- **Le déploiement** est décrit en Terraform, qui pilote le Docker de la VM par SSH.

| Couche | Technologies |
|---|---|
| Backend | Python 3.12, FastAPI, Uvicorn, httpx, `google-genai`, SQLite ; dépendances gérées avec [uv](https://docs.astral.sh/uv/) |
| Modèles | Google Gemini (cloud), Ollama avec `phi4-mini` et `qwen3.5:4b` (local) |
| Frontend | React 19, Vite 8, TypeScript 7, Motion ; graphiques en SVG et CSS, sans bibliothèque ; lint avec oxlint |
| Infrastructure | Vagrant + VMware Workstation (VM Debian 13), Docker, nginx, Terraform (provider `kreuzwerker/docker`) |

## Démarrage rapide

Environnement de développement : l'API et l'interface tournent sur le poste, avec rechargement automatique.

### Prérequis

- [Python 3.12](https://www.python.org/) et [uv](https://docs.astral.sh/uv/)
- [Node.js](https://nodejs.org/) 24 et npm
- Une clé API [Google Gemini](https://aistudio.google.com/apikey) pour le modèle cloud
- [Ollama](https://ollama.com/) pour les modèles locaux (facultatif)

### 1. Configurer la clé API

```powershell
Copy-Item .env.example .env
```

Renseigner `GEMINI_API_KEY` dans `.env`. Ce fichier est ignoré par git.

### 2. Télécharger les modèles locaux (facultatif)

```powershell
ollama pull phi4-mini
```

```powershell
ollama pull qwen3.5:4b
```

### 3. Lancer l'API

```powershell
cd api; uv run uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

L'API répond sur http://127.0.0.1:8000/api, avec sa documentation interactive sur http://127.0.0.1:8000/api/docs.

### 4. Lancer l'interface

```powershell
cd frontend; npm install; npm run dev
```

L'interface s'ouvre sur http://127.0.0.1:5173. Vite relaie `/api` vers l'API locale.

> Sous Windows, arrêter l'API avant un `uv add` ou un `uv sync` : le serveur verrouille des fichiers de l'environnement virtuel.

## Déploiement

La production tourne sur une VM Debian 13 créée par Vagrant, dans deux conteneurs Docker déployés par Terraform :

```powershell
cd vagrant; vagrant up
```

```powershell
cd terraform; terraform init; terraform apply
```

La clé Gemini se donne dans `terraform/terraform.tfvars` (ignoré par git, modèle dans `terraform.tfvars.example`) ou par la variable d'environnement `TF_VAR_gemini_api_key`. L'application est alors disponible sur http://192.168.116.50/.

Les données sont dans un volume Docker protégé contre la suppression : un redéploiement ne perd aucune analyse. Seule l'image modifiée est reconstruite.

Le détail est dans [`terraform/README.md`](terraform/README.md) : prérequis, variables, accès à Ollama depuis la VM et retrait de l'application en gardant les données.

## API

Toutes les routes sont sous `/api`. La documentation OpenAPI complète est sur `/api/docs`.

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/api/health` | État de l'API |
| `GET` | `/api/providers` | Modèles disponibles |
| `GET` | `/api/providers/status` | Disponibilité de chaque modèle (cloud ou local) |
| `POST` | `/api/chat` | Conversation avec un modèle (avec les derniers échanges) |
| `GET` | `/api/tickets` | Les 500 tickets |
| `GET` | `/api/tickets/{id}` | Un ticket |
| `POST` | `/api/triage` | Analyse d'un ticket, enregistrée en base |
| `GET` | `/api/triage/analyses` | Analyses enregistrées (filtres : ticket, modèle, profondeur, sévérité) |
| `GET` | `/api/triage/summary` | Tickets analysés et sévérités par modèle et profondeur |
| `GET` | `/api/triage/stats` | Statistiques du tableau de bord, dont les tickets en désaccord |
| `POST` | `/api/batch/{provider}/start` | Lance un tri en lot |
| `POST` | `/api/batch/{provider}/stop` | Arrête un tri en lot |
| `GET` | `/api/batch` | Avancement des tris en cours |

Exemple :

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/triage -ContentType 'application/json' -Body '{"ticket_id": "TKT-0001", "provider": "gemini", "mode": "complet"}'
```

## Analyse en ligne de commande

Un script fait trier les tickets par l'API en cours d'exécution et compte les sévérités :

```powershell
cd api; uv run python scripts/analyse_tickets.py --provider gemini --limit 10 --rapide
```

Options : `--provider` (obligatoire), `--limit`, `--rapide`, `--workers`, `--tout` (refaire les tickets déjà triés), `--output` (détail en JSON) et `--url` (viser la production, par exemple `http://192.168.116.50`).

## Sécurité

- **Aucun secret dans le dépôt** : la clé API est dans `.env` ou `terraform.tfvars`, tous deux ignorés par git. `terraform.tfstate` contient la clé en clair : il est ignoré lui aussi et ne doit jamais être partagé.
- **Surface réduite** : en production, seul nginx est exposé. Le backend n'a aucun port publié.
- **Ollama** n'est ouvert qu'au réseau privé de la VM, par une règle de pare-feu limitée à ce réseau.
- **Contenu des modèles** : les réponses sont affichées comme du texte. Le gras et le code sont mis en forme sans injecter de HTML.
- **Les tickets** de `data/tickets.json` sont fictifs.

## Structure du dépôt

```
assistant-soc/
├── api/                  Backend FastAPI
│   ├── main.py           Application et routes /api
│   ├── routers/          chat, batch, triage, tickets
│   ├── llm/              Clients Gemini et Ollama, prompt SOC commun
│   ├── triage.py         Analyse d'un ticket et tri en lot
│   ├── stats.py          Statistiques du tableau de bord
│   ├── db.py             Base SQLite des analyses
│   ├── scripts/          Analyse en ligne de commande
│   └── Dockerfile
├── frontend/             Interface React (voir frontend/README.md)
│   ├── src/components/   Écrans et graphiques
│   ├── nginx.conf        Service des fichiers et relais /api
│   └── Dockerfile
├── data/                 500 tickets SOC fictifs (runbooks et CVE à venir)
├── terraform/            Déploiement sur la VM (voir terraform/README.md)
├── vagrant/              VM Debian 13 avec Docker
└── docs/screenshots/     Captures d'écran du README
```

## Feuille de route

- [x] Tri des tickets par plusieurs modèles, cloud et locaux
- [x] Base des analyses, historique et tableau de bord
- [x] Séparation frontend et backend, déploiement Terraform
- [ ] `/summarize` : résumé d'un ticket ou d'un incident
- [ ] RAG : recherche dans les runbooks, les CVE et les tickets pour appuyer les réponses du chat
- [ ] Runbooks (30) et CVE 2024-2026 (200) dans `data/`

---

<sub>Projet réalisé dans le cadre du cours Formatik « Développement Solution IA ».</sub>
