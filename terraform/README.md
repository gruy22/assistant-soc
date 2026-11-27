# Déploiement de l'assistant SOC avec Terraform

Ce projet déploie l'application dans un conteneur Docker sur la VM Debian 13 créée par `../vagrant/Vagrantfile`. Le conteneur contient l'API FastAPI et l'interface React compilée, servie par FastAPI à la racine du site.

Terraform pilote le Docker de la VM **à distance, par SSH**, avec le provider `kreuzwerker/docker`. L'image est construite dans la VM à partir du code local (`api/`, `data/` et `frontend/`, voir `../.dockerignore`) : aucune copie manuelle n'est nécessaire. Le frontend est compilé par une étape Node du `Dockerfile`, et Node ne reste pas dans l'image finale.

## Prérequis

- Terraform 1.6 ou plus récent.
- Un client `ssh` dans le PATH. Le client OpenSSH de Windows ou celui de Git fonctionnent.
- La VM démarrée (`vagrant up` dans `../vagrant`), avec Docker et le stockage d'images classique (provisionnement `docker` du Vagrantfile).
- Pour les modèles locaux (phi4, qwen), Ollama joignable depuis la VM. Voir [Ollama](#ollama).

## Configuration : aucun secret dans le dépôt

```bash
cp terraform.tfvars.example terraform.tfvars
```

Renseigner `gemini_api_key` dans `terraform.tfvars`. Ce fichier est ignoré par git. Autre possibilité, sans fichier : la variable d'environnement `TF_VAR_gemini_api_key`.

Les autres variables ont des valeurs par défaut adaptées à la VM Vagrant :

| Variable | Défaut | Rôle |
|---|---|---|
| `vm_host` | `192.168.116.50` | IP de la VM |
| `vm_user` | `vagrant` | utilisateur SSH, membre du groupe `docker` |
| `ssh_private_key_path` | clé générée par Vagrant | chemin de la clé privée (seul le chemin est configuré, jamais la clé) |
| `ollama_url` | `http://192.168.116.1:11434` | Ollama de Windows, vu depuis la VM |
| `api_port` | `8000` | port publié sur la VM |
| `gemini_rpm` | `15` | requêtes Gemini par minute, partagées par tous les appels de l'API (quota de l'offre gratuite) |
| `data_volume_name` | `assistant-soc-data` | volume Docker de la base des analyses |

> **Attention :** le fichier d'état `terraform.tfstate` contient la clé Gemini en clair, c'est le fonctionnement normal de Terraform. Il est ignoré par git : ne jamais le commiter ni le partager.

## Déployer

```bash
terraform init      # une seule fois : télécharge le provider
terraform plan      # affiche ce qui va changer
terraform apply
```

À la fin, Terraform affiche les adresses de l'application (`app_url`, http://192.168.116.50:8000/), de l'API et de la documentation. L'`apply` attend que le conteneur soit déclaré sain par sa vérification sur `/health`.

## Mettre à jour après une modification du code

Relancer `terraform apply`. Une empreinte des fichiers de `api/`, `data/` et `frontend/` (hors `node_modules/` et `dist/`) détecte les changements : l'image est reconstruite et le conteneur remplacé. Sans modification, `terraform plan` répond « No changes ».

## Base de données des analyses

Les analyses de tickets sont enregistrées dans une base SQLite, dans le volume Docker `assistant-soc-data`, monté sur `/app/var` dans le conteneur. Ce volume **survit aux redéploiements** : le conteneur est remplacé, les données restent.

Le volume est protégé par `prevent_destroy`, donc un simple `terraform destroy` est refusé.

## Supprimer le déploiement

Pour supprimer l'application en **gardant les analyses** :

```bash
terraform destroy -target=docker_container.api -target=docker_image.api
```

Pour tout supprimer, **analyses comprises**, retirer d'abord le bloc `lifecycle { prevent_destroy = true }` du volume dans `main.tf`, puis lancer `terraform destroy`.

La VM elle-même n'est jamais touchée.

## Ollama

Par défaut, le conteneur utilise l'Ollama de Windows, à l'adresse `192.168.116.1`, celle de Windows sur le réseau NAT VMware. Ollama doit donc écouter sur le réseau (paramètre « Expose Ollama to the network »). Le pare-feu Windows doit n'autoriser que le réseau VMnet8, avec cette commande à lancer dans PowerShell **en administrateur** :

```powershell
New-NetFirewallRule -DisplayName "Ollama - VMnet8 uniquement" -Direction Inbound -Action Allow `
  -Program "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" -Protocol TCP -LocalPort 11434 `
  -LocalAddress 192.168.116.1 -RemoteAddress 192.168.116.0/24 -Profile Any
```

Pour utiliser un autre serveur Ollama, il suffit de changer `ollama_url`.
