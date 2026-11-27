# Plan : déploiement de l'application sur la VM Vagrant avec Terraform

Statut : **validé avec l'option A** (Ollama de Windows) et réalisé le 27/11/2026. API déployée sur http://192.168.116.50:8000 et vérifiée (Gemini via la VM, conteneur sain, aucun `.env` dans l'image, `plan` sans changement après l'`apply`, clé absente des fichiers versionnés). Ajustements : `use_legacy_builder = true` (le builder buildx cherchait un Docker local sous Windows) ; stockage d'images classique activé dans la VM. Ollama exposé au seul réseau VMnet8 (règle de pare-feu « Ollama - VMnet8 uniquement » créée par l'utilisateur en administrateur, puis réglage « Expose » d'Ollama) : phi4 (≈ 20 s) et qwen (≈ 31 s) répondent via l'API déployée.

Les plans précédents (API, Gemini, Ollama, playground, analyse en lot) sont réalisés et figurent dans l'historique git.

## Objectif

Une seule commande, `terraform apply`, depuis Windows, déploie l'API FastAPI (playground compris) sur la VM Debian 13 (`192.168.116.50`) dans un conteneur Docker. Chaque modification du code se redéploie avec la même commande. Le projet peut être publié sur GitHub : aucun secret n'est écrit dans les fichiers versionnés.

## Principe retenu

Terraform pilote **le Docker de la VM à distance, via SSH**, avec le provider `kreuzwerker/docker` 4.7, dernière version au 27/11/2026. Ce choix évite d'installer quoi que ce soit en plus dans la VM, et c'est l'usage prévu par le provider.

```
Windows (terraform apply)
   │  SSH (clé Vagrant), Docker distant
   ▼
VM Debian 13, 192.168.116.50
   └── conteneur « assistant-soc-api », port 8000
          ├── Gemini (Internet)
          └── Ollama (phi4, qwen), voir le point à trancher
```

- **Build :** l'image est construite par le Docker de la VM à partir du code local. D'après la doc, le contexte de build est lu sur la machine qui lance Terraform, donc il n'y a rien à copier à la main.
- **Redéploiement automatique :** un `triggers` calcule une empreinte de tous les fichiers de `api/` et `data/`. Si un fichier change, `terraform apply` reconstruit l'image et remplace le conteneur. Sinon, il ne fait rien.

## Étapes

### 1. Conteneuriser l'API

- **`api/Dockerfile` :**
  - image de base `python:3.12-slim` et `uv` ;
  - installation des dépendances depuis `pyproject.toml` / `uv.lock` ;
  - copie de `api/` et `data/` ;
  - démarrage par `uvicorn main:app --host 0.0.0.0 --port 8000`, sans `--reload`, ce qui convient à la production.
- **`.dockerignore` à la racine :** exclut `.env`, `.venv/`, `.vagrant/`, `terraform/`, `.git/` et les fichiers `*.tfstate`. **Le `.env` ne doit jamais entrer dans l'image.**
- **Le code ne change pas :** `clients.py` lit déjà `GEMINI_API_KEY` et `OLLAMA_HOST` dans l'environnement. Dans le conteneur, `load_dotenv()` ne trouve aucun `.env` et ne fait rien.

### 2. Préparer la VM (Vagrantfile)

- **Stockage d'images :** si le build échoue à cause du stockage « containerd », ajouter au provisionnement `docker` un `/etc/docker/daemon.json` qui le désactive (`"features": {"containerd-snapshotter": false}`). À vérifier pendant l'exécution.

### 3. Projet Terraform (`terraform/`)

| Fichier | Contenu |
|---|---|
| `versions.tf` | Terraform >= 1.6, provider `kreuzwerker/docker` ~> 4.7 |
| `providers.tf` | `host = "ssh://<user>@<ip>:22"` et `ssh_opts` (clé privée, `StrictHostKeyChecking=accept-new`), tout venant des variables |
| `variables.tf` | `vm_host`, `vm_user`, `ssh_private_key_path`, `gemini_api_key` (**sensitive**), `ollama_url`, `api_port`, `image_name` |
| `main.tf` | `docker_image` (build + triggers) et `docker_container` : variables d'environnement, port, `restart = "unless-stopped"`, healthcheck sur `/health`, `wait = true` |
| `outputs.tf` | URL de l'API, du playground et de la doc |
| `terraform.tfvars.example` | modèle **sans valeur secrète**, à copier en `terraform.tfvars` |
| `README.md` | prérequis, configuration, commandes, mise à jour, destruction |

### 4. Secrets : rien en dur

- **Clé Gemini :** variable `gemini_api_key` marquée `sensitive`, donc masquée dans la sortie de `plan` et `apply`. Deux façons de la fournir :
  - dans `terraform/terraform.tfvars`, que le `.gitignore` exclut déjà (`*.tfvars`) ;
  - ou par la variable d'environnement `TF_VAR_gemini_api_key`, sans aucun fichier.
- **Le fichier d'état de Terraform contient la clé en clair.** C'est le fonctionnement normal de Terraform. `*.tfstate` est déjà dans le `.gitignore`, donc il reste local.
- **Clé SSH :** seul son chemin est une variable, la clé elle-même n'est jamais copiée dans le projet. Par défaut, c'est la clé générée par Vagrant (`vagrant/.vagrant/...`, ignorée par git).
- **Avant tout commit :** vérifier qu'aucun `.tfvars`, `.tfstate` ou `.env` n'est suivi par git.

### 5. Déployer et vérifier

Depuis `terraform/` :

```bash
terraform init
terraform plan
terraform apply
```

Vérifications :
- `http://192.168.116.50:8000/health` répond depuis Windows ;
- le playground fonctionne ;
- un appel Gemini et un appel au modèle local passent par la VM ;
- modifier un fichier, relancer `terraform apply` et vérifier que seuls l'image et le conteneur sont remplacés ;
- un `apply` sans modification ne change rien.

### 6. Finaliser

- Mettre à jour `CLAUDE.md`.
- Pas de commit automatique : il sera proposé à la fin.

## Point à trancher : où tourne Ollama (phi4, qwen) ?

| | **A. Ollama de Windows (proposé)** | B. Ollama dans un conteneur sur la VM |
|---|---|---|
| Principe | Le conteneur appelle `http://192.168.116.1:11434`, l'adresse de Windows sur le NAT VMware | Terraform déploie aussi un conteneur `ollama/ollama` et télécharge les modèles dans la VM |
| Performance | 4 cœurs et 16 Go de RAM du PC, modèles déjà sur `D:` | 2 vCPU et 4 Go de RAM dans la VM : phi4 passe de justesse, **qwen 4B ne tient pas** sans passer la VM à 8 Go |
| Espace disque | Rien de plus | +6 Go de modèles dans la VM |
| Autonomie du déploiement | Dépend d'Ollama sur Windows | Tout est dans la VM |
| À régler | Ollama n'écoute aujourd'hui que sur `127.0.0.1`. Il faut activer « Expose Ollama to the network » dans les paramètres d'Ollama, puis **restreindre l'accès au seul réseau VMnet8** par une règle du pare-feu Windows, sinon Ollama serait visible depuis ton Wi-Fi | Augmenter la RAM de la VM si on veut qwen |

`ollama_url` reste une variable Terraform dans les deux cas : on pourra changer d'option plus tard sans toucher au code.
