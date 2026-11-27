# assistant-soc

Assistant IA pour un SOC (Security Operations Center), réalisé dans le cadre du cours Formatik « Développement Solution IA » (formateur : Fabrice).

- Dépôt GitHub **public** : https://github.com/gruy22/assistant-soc (branche `main`)
- Langue du projet : français (commentaires, commits, documentation)

## Architecture cible

```
assistant-soc/
├── api/                  Backend FastAPI (Python)
│   ├── main.py           application FastAPI
│   ├── routers/          endpoints /triage, /chat, /summarize
│   ├── llm/              clients LLM cloud + local
│   ├── rag/              chunking, embeddings, retrieve
│   └── pyproject.toml    dépendances gérées par uv
├── frontend/             React (jour 6)
├── data/
│   ├── tickets.json      500 tickets SOC fictifs
│   ├── runbooks/         30 runbooks Markdown
│   └── cve.json          200 CVE 2024-2026
└── terraform/            main.tf (jour 3)
```

Fonctions de l'API :
- `/triage` : trier / prioriser les tickets SOC
- `/chat` : discuter avec l'assistant (RAG sur runbooks, CVE, tickets)
- `/summarize` : résumer un ticket ou un incident

État actuel :
- `api/main.py` : application FastAPI, charge le `.env` de la racine (`python-dotenv`), expose `GET /health` → `{"status": "ok"}` et inclut le router `playground`.
- `api/pyproject.toml` / `uv.lock` : dépendances `fastapi`, `uvicorn[standard]`, `python-dotenv`, `google-genai`, `httpx`.
- `api/llm/clients.py` : une fonction par fournisseur LLM, toutes avec la signature `fournisseur(prompt: str, system: str | None = None, history: list[Message] | None = None, max_tokens: int | None = None) -> str`, température 0.1 pour toutes. `max_tokens` coupe la réponse générée (Gemini `max_output_tokens`, Ollama `num_predict`). `history` = messages précédents `{"role": "user" | "assistant", "content": ...}` ; seuls les `HISTORY_MAX_MESSAGES` (6, soit 3 échanges) derniers sont envoyés au modèle.
  - `gemini()` : modèle `gemini-3.5-flash-lite` (le 3.1 Flash-Lite, moins cher, était trop souvent saturé ; la température est prise en compte jusqu'aux modèles 3.5 et ignorée à partir de 3.6 ; réflexion `MINIMAL`).
  - `ollama()` : modèle local `phi4-mini` via l'API Ollama (`POST /api/chat`, `http://127.0.0.1:11434`, surchargeable par la variable `OLLAMA_HOST`), appelée avec `httpx`. Sous Windows, Ollama renvoie parfois 500 alors que la génération a réussi (« health resp: … wsarecv ») : `ollama()` fait jusqu'à 3 tentatives sur les erreurs 5xx (`OLLAMA_ATTEMPTS`), espacées de 2 s (`OLLAMA_RETRY_DELAY_S` : une nouvelle tentative immédiate échouait aussi, notamment juste après un changement de modèle), puis lève une `RuntimeError` avec le vrai message d'Ollama (champ `error`). Pas de nouvelle tentative sur les 4xx.
  - `qwen()` : modèle local `qwen3.5:4b` via Ollama, **réflexion désactivée** (`"think": false` ; Qwen3.5 est un modèle à réflexion, sinon très lent sur CPU). Les appels Ollama passent par `_ollama_chat(model, ...)` commun (n'envoie `think` qu'aux modèles à réflexion : Ollama le refuse sur les autres).
  - `PROVIDERS` : registre `nom -> (fonction, modèle)` (`gemini`, `phi4`, `qwen`) ; ajouter un fournisseur ici le rend disponible dans le playground (chat et cartes d'analyse).
  - Comparaison locale du 27/11/2026 (6 premiers tickets, mode complet, CPU i7-1165G7 sans GPU) : phi4-mini ≈ 13 s/ticket (128 tokens, 12 tok/s, classe presque tout en HIGH) ; qwen3.5:4b ≈ 27 s/ticket (178 tokens, 9 tok/s, plus nuancé : surtout MEDIUM, réponses plus détaillées) ; qwen3.5:2b ≈ 23 s/ticket (plus bavard, donc pas plus rapide) : non retenu. Mode rapide qwen ≈ 10 s/ticket.
- `api/routers/playground.py` + `api/static/playground.html` : interface de test type chat, sur http://127.0.0.1:8000/playground, avec bascule entre fournisseurs. Endpoints : `GET /playground/providers`, `POST /playground/ask` `{provider, prompt, system?, max_tokens?, history}` (`system` s'ajoute au prompt SOC, il ne le remplace pas) → `{provider, model, answer, duration_s}`. Mémoire de conversation courte : la page garde l'historique côté navigateur (échanges réussis, partagés entre fournisseurs, remis à zéro par « Effacer ») et envoie les 6 derniers messages ; le serveur ne stocke rien.
- `api/llm/prompts.py` : `SOC_SYSTEM_PROMPT`, règles communes à **tous** les utilisateurs et tous les appels LLM (rôle analyste SOC L2, contexte PME 500 postes AD + Linux / équipe de 2, réponses en français, 3 actions max, « incertitude » plutôt qu'inventer, format Sévérité HIGH/MEDIUM/LOW + Explication 2 phrases + Actions numérotées). Chaque fonction de `clients.py` l'applique toujours ; le paramètre `system` ne fait qu'ajouter des instructions à la suite, il ne le remplace pas.
- `api/scripts/analyse_tickets.py` : envoie chaque ticket de `data/tickets.json` à `POST /playground/ask` (l'API doit tourner) et compte les tickets par sévérité (HIGH / MEDIUM / LOW / INCERTITUDE, plus NON RECONNUE et ERREUR). Options : `--provider` (obligatoire), `--limit`, `--rapide`, `--workers` (appels simultanés : 1 par défaut pour phi4, car Ollama sur CPU traite un appel à la fois et produit plus d'erreurs 500 en parallèle ; 4 sinon), `--output` (détail JSON par ticket). **Mode rapide** : consigne « sévérité seule » ajoutée au prompt + réponse coupée à 12 tokens (`FAST_MAX_TOKENS`), car les modèles ignorent souvent la consigne ; la ligne « Sévérité » arrive en premier et reste lisible. Mesuré sur 10 tickets : phi4 ≈ 3 s par ticket au lieu de 12-14 s, même classement que le mode complet. Ex. : `uv run python scripts/analyse_tickets.py --provider gemini --limit 10`. La fonction `run_analysis()` est réutilisée par le playground.
- Analyse en lot depuis le playground (panneau « Analyse des tickets », un bouton et un champ « nombre de tickets » par fournisseur) : `POST /playground/analysis/{provider}/start` (corps optionnel `{"limit": N, "mode": "rapide" | "complet"}`, N ≥ 1 : les N premiers tickets, absent = tous ; mode `complet` par défaut côté API, `rapide` présélectionné dans la page) lance `run_analysis` dans un thread (une analyse max par fournisseur, 409 sinon), `POST /playground/analysis/{provider}/stop` l'arrête (les appels en cours se terminent), `GET /playground/analysis` renvoie `{tickets_total, jobs}` avec, par fournisseur, l'avancement (fait / total, temps écoulé, temps restant estimé au débit moyen, temps moyen par ticket, compteurs par sévérité, 5 premières erreurs). Durées mesurées le 22/10/2026 : phi4 ≈ 12-14 s par ticket (CPU seul, ~11 tokens/s, Ollama traite un appel à la fois ; c'est la génération d'environ 140 tokens qui coûte, pas la lecture du prompt) ; Gemini 7-20 s par appel selon la charge de Google, mais 4 appels en parallèle. La page interroge cet état toutes les 2 s. L'état est en mémoire : **un rechargement d'uvicorn (modification d'un .py) interrompt l'analyse en cours**.
- `api/db.py` : base **SQLite** des analyses de tickets (`sqlite3` de Python, mode WAL, une connexion par opération). Table `analyses` : `id`, `ticket_id`, `provider`, `model`, `mode`, `severity`, `answer`, `duration_s`, `analysed_at` (UTC) ; une ligne par analyse **réussie** (les erreurs ne sont pas enregistrées, donc retentées), historique conservé. Emplacement : variable `DB_PATH`, sinon `var/assistant-soc.db` à la racine (dev ; `var/` et `*.db` ignorés par git et par `.dockerignore`). Table créée au démarrage (`db.init_db()` dans `main.py`).
- `api/triage.py` : analyse d'un ticket (prompt, mode rapide `FAST_INSTRUCTIONS` + `FAST_MAX_TOKENS`, lecture de la sévérité `extract_severity`, `load_tickets`) + enregistrement en base. `api/routers/triage.py` : `POST /triage` `{ticket_id, provider, mode}` (404 ticket inconnu, 400 fournisseur inconnu, 502 erreur LLM, rien d'enregistré dans ces cas), `GET /triage/summary` (par fournisseur et mode : tickets analysés + sévérités de la dernière analyse de chaque ticket), `GET /triage/analysed?provider&mode` (ids déjà analysés), `GET /triage/analyses?ticket_id&provider&mode&limit`.
- Le script `analyse_tickets.py` et les boutons du playground passent par `POST /triage` : l'analyse est enregistrée dans la base de l'API visée (dev local ou prod VM, bases séparées). Les tickets déjà analysés pour le même fournisseur **et** le même mode sont ignorés par défaut (script : `--tout` pour forcer ; playground : case « ignorer les déjà analysés », `skip_analysed` dans le corps de `/playground/analysis/{provider}/start`, nombre d'ignorés dans `skipped`). Chaque carte affiche « En base : X / 500 » pour le mode choisi.
- `routers/` : `playground.py` et `triage.py` ; `/chat` et `/summarize` restent à faire. `rag/` ne contient qu'une docstring.
- `data/tickets.json` : 500 tickets SOC fictifs fournis par le cours (champs communs `id`, `timestamp`, `source`, `category`, `host`, `event`, plus des champs selon la catégorie ; pas de champ de sévérité). `cve.json` est une liste vide, `runbooks/` est vide.
- `frontend/` : vide (jour 6).
- `api/Dockerfile` + `.dockerignore` (racine, liste blanche `api/` + `data/`, exclut `.venv`, `__pycache__`, `.env`) : image `python:3.12-slim` + uv 0.13.4, utilisateur non-root `app`, `uvicorn main:app --host 0.0.0.0 --port 8000` (sans reload). Contexte de build = racine du projet.
- `terraform/` : déploie l'API sur la VM Vagrant (voir `terraform/README.md`). Provider `kreuzwerker/docker` ~> 4.7 qui pilote le Docker de la VM **par SSH** (`host = ssh://vagrant@192.168.116.50`, `ssh_opts` avec la clé Vagrant). `docker_image` construit l'image dans la VM depuis le code local (`use_legacy_builder = true` obligatoire : le builder buildx par défaut cherche un Docker local sous Windows) ; `triggers.source_hash` = empreinte de `api/**` + `data/**` + `.dockerignore` (hors `.venv`, `__pycache__`, `.env`) → modification du code = reconstruction + remplacement du conteneur au prochain `apply`. `docker_container` : `restart = unless-stopped`, healthcheck Python sur `/health`, `wait = true`, env `GEMINI_API_KEY`, `OLLAMA_HOST` et `DB_PATH=/app/var/assistant-soc.db`. `docker_volume.data` (`assistant-soc-data`) monté sur `/app/var` : la base survit aux redéploiements (vérifié avec `-replace=docker_container.api`) ; `prevent_destroy` bloque `terraform destroy` en entier → supprimer l'appli en gardant les données : `terraform destroy -target=docker_container.api -target=docker_image.api`. Le Dockerfile crée `/app/var` appartenant à `app` (droits recopiés dans le volume neuf). Secrets : `gemini_api_key` (sensitive, obligatoire) dans `terraform/terraform.tfvars` (ignoré) ou `TF_VAR_gemini_api_key` ; **`terraform.tfstate` contient la clé en clair, ignoré par git**. Fichiers : `versions.tf`, `providers.tf`, `variables.tf`, `main.tf`, `outputs.tf`, `terraform.tfvars.example`, `.terraform.lock.hcl` (à commiter). Le build exige le stockage d'images Docker classique (`containerd-snapshotter: false` dans `/etc/docker/daemon.json` de la VM, posé par le Vagrantfile). Déployé et vérifié le 27/11/2026 : http://192.168.116.50:8000/playground.
- Terraform sous Windows : `fileset` refuse les motifs `{a,b}` (un appel par motif). Binaire : `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Hashicorp.Terraform_...\terraform.exe` (dans le PATH utilisateur).
- `vagrant/Vagrantfile` : VM Debian 13 (`bento/debian-13`) pour VMware Workstation (`vmware_desktop`), 4 Go de RAM, 2 vCPU, disque principal 64 Go (taille du disque de la box : 50 Go demandés impossibles, Vagrant ne réduit pas un disque ; `config.vm.disk ... primary: true` + provisionnement « agrandir-disque » qui étend partition étendue, partition LVM, PV et volume racine si la taille est augmentée), IP fixe `192.168.116.50` sur le NAT VMnet8 via `base_mac` + `base_address` (réservation DHCP faite par la Vagrant VMware Utility). Fichiers de la VM dans `D:/VM/vagrant` (`clone_directory`, copie complète, ≈ 6,6 Go). VM créée et vérifiée le 27/11/2026 (Debian 13.1, IP .50, accès Internet). Commandes Vagrant à lancer avec `VAGRANT_HOME=D:\Vagrant` dans le shell (variable utilisateur, absente des shells ouverts avant). Erreur transitoire fréquente « communications error with the Vagrant VMware Utility » (au `vagrant up` comme au `vagrant reload`) : relancer `vagrant up` suffit. Provisionnements (dans l'ordre) : `agrandir-disque`, `dns` (le DNS du NAT VMware relaie vers celui de Windows, Quad9 9.9.9.9, qui refuse `registry-1.docker.io` : la VM utilise 1.1.1.1 et 8.8.8.8, `nohook resolv.conf` dans `/etc/dhcpcd.conf`, l'IP reste en DHCP), `docker` (Docker Engine 29 + plugins buildx et compose depuis le dépôt officiel Docker, `vagrant` dans le groupe `docker`). Relancer un seul provisionnement : `vagrant provision --provision-with docker`. Accès : `vagrant ssh` ou `ssh vagrant@192.168.116.50` (mot de passe `vagrant`, ou clé `vagrant/.vagrant/machines/default/vmware_desktop/private_key`). Prérequis : Vagrant VMware Utility (MSI admin) + `vagrant plugin install vagrant-vmware-desktop`. `VAGRANT_HOME` = `D:\Vagrant` (variable utilisateur) pour garder box et plugins hors de C:.

Le cours avance étape par étape : ne pas écrire de code ni générer de données sans demande explicite de l'utilisateur.

Commandes (depuis `api/`) :
- Lancer l'API en local avec rechargement : `uv run uvicorn main:app --reload --host 127.0.0.1 --port 8000` (docs : http://127.0.0.1:8000/docs, playground : http://127.0.0.1:8000/playground)
- Modèles locaux : `ollama pull phi4-mini` et `ollama pull qwen3.5:4b` (une fois) ; Ollama doit tourner (application lancée au démarrage de Windows, port 11434)
- Ollama est **exposé au réseau** (réglage « Expose Ollama to the network », colonne `expose` = 1 de `%LOCALAPPDATA%\Ollama\db.sqlite` → écoute sur `0.0.0.0:11434`) pour que le conteneur de la VM le joigne à `http://192.168.116.1:11434`. Le pare-feu Windows ne l'autorise que depuis VMnet8 : règle « Ollama - VMnet8 uniquement » (entrant, ollama.exe, TCP 11434, local 192.168.116.1, distant 192.168.116.0/24). Ne pas ajouter de règle plus large. Créer/modifier une règle de pare-feu demande les droits administrateur (la session de Claude ne les a pas : fournir la commande à l'utilisateur).
- Ollama ne garde **qu'un modèle en mémoire à la fois** (variable utilisateur `OLLAMA_MAX_LOADED_MODELS=1`, prise en compte par l'application Ollama) : phi4 + qwen chargés ensemble occupaient ≈ 6,5 Go et laissaient 1 Go de RAM libre (PC de 16 Go, deux arrêts brutaux le 27/11/2026, cause non confirmée). Changer de modèle local recharge le modèle (quelques secondes). Si le PC crashe, Ollama et l'API locale sont à relancer ; la VM et son conteneur reviennent seuls (ou `vagrant up`).
- Les modèles Ollama sont stockés sur **`D:\Ollama\models`** (C: manque de place). Le réglage qui compte est celui de l'application Ollama (paramètre « Model location », colonne `models` de `%LOCALAPPDATA%\Ollama\db.sqlite`) : il prime sur la variable `OLLAMA_MODELS` (aussi réglée sur ce chemin, au niveau utilisateur).
- Ajouter une dépendance : `uv add <paquet>`
- Exécuter dans l'environnement du projet : `uv run <commande>`
- Sous Windows, arrêter uvicorn avant `uv add` / `uv sync` : le serveur verrouille des fichiers de `.venv` et l'installation échoue (« Accès refusé »).

## Stack

- **Backend** : Python 3.12, FastAPI, dépendances gérées avec `uv` (`api/pyproject.toml`)
- **LLM** : cloud (Google Gemini, clé `GEMINI_API_KEY`) + local (Ollama, `phi4-mini` et `qwen3.5:4b`)
- **RAG** : découpage, embeddings et recherche sur `data/`
- **Frontend** : React
- **Infra** : VM Debian 13 (Vagrant + VMware Workstation) avec Docker ; déploiement de l'API par Terraform 1.16.x (provider Docker via SSH)

## Secrets et clés API

- Toutes les clés API sont dans `.env` à la racine (actuellement : `GEMINI_API_KEY`), chargé par `api/main.py`. Les noms des variables sont listés dans `.env.example`.
- `.env` est ignoré par git. Le dépôt étant public, ne jamais commiter de secret, ne jamais écrire une clé en dur dans le code ni afficher sa valeur.
- Le code charge les clés depuis `.env` par leur nom (ex. `python-dotenv`, `process.env`).
- Si une nouvelle clé est nécessaire, demander à l'utilisateur de l'ajouter dans `.env` et documenter son nom dans un `.env.example` (sans valeur).
- `*.tfvars` et `*.tfstate` sont aussi ignorés : y mettre les valeurs sensibles Terraform, jamais dans les `.tf`.

## Environnement de développement

- Windows 11, PowerShell
- Outils installés : git, GitHub CLI (`gh`, compte `gruy22`), Terraform, Node.js/npm, Python 3.12, uv, Ollama (0.40.18, mise à jour automatique), Vagrant 2.4.9, VMware Workstation 17.6 (réseaux : VMnet1 host-only 192.168.153.0/24, VMnet8 NAT 192.168.116.0/24)
- Disque C: presque plein : tout ce qui est volumineux (modèles, VM, box) va sur D:.

## Conventions

- Commits en français, petits et ciblés ; pousser sur `main` sauf demande contraire.
- Mettre à jour ce fichier quand la stack, la structure ou les commandes changent.
