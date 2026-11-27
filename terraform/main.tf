# Deux conteneurs sur un réseau Docker privé de la VM :
#   frontend (nginx) : seul exposé, sert l'application React et relaie /api vers le backend ;
#   api (FastAPI)    : JSON uniquement, joignable seulement par le réseau privé.

locals {
  project_root = abspath("${path.module}/..")

  # Fichiers de chaque image (même périmètre que son .dockerignore). Leur empreinte déclenche la
  # reconstruction de cette image seulement, puis le remplacement de son conteneur.
  # (pas de motif {a,b} : fileset le refuse sous Windows ; pour le frontend, des motifs ciblés
  # évitent de parcourir node_modules/ et dist/)
  api_files = sort([
    for f in setunion(
      fileset(local.project_root, "api/**"),
      fileset(local.project_root, "data/**"),
      fileset(local.project_root, ".dockerignore"),
    ) : f
    if !startswith(f, "api/.venv/") && !strcontains(f, "__pycache__") && !endswith(f, ".env") && !strcontains(f, ".db")
  ])
  frontend_files = sort(setunion(
    fileset(local.project_root, "frontend/*"),
    fileset(local.project_root, "frontend/src/**"),
    fileset(local.project_root, "frontend/public/**"),
  ))
  api_hash      = sha1(join("", [for f in local.api_files : filesha1("${local.project_root}/${f}")]))
  frontend_hash = sha1(join("", [for f in local.frontend_files : filesha1("${local.project_root}/${f}")]))
}

resource "docker_network" "app" {
  name = var.network_name
}

# Base SQLite des analyses : le volume survit au remplacement du conteneur à chaque déploiement
resource "docker_volume" "data" {
  name = var.data_volume_name

  # Un terraform destroy ne doit pas effacer les analyses par erreur. Pour vraiment supprimer
  # le volume : retirer ce bloc, ou `docker volume rm` dans la VM.
  lifecycle {
    prevent_destroy = true
  }
}

# --- Backend : API seule -------------------------------------------------------

# Image construite par le Docker de la VM, à partir du code local
resource "docker_image" "api" {
  name = "${var.api_image_name}:latest"

  build {
    context    = local.project_root
    dockerfile = "api/Dockerfile"
    # Le builder buildx (défaut du provider 4.x) cherche un Docker local sous Windows au lieu
    # de passer par la connexion SSH du provider : le builder classique l'utilise bien.
    use_legacy_builder = true
  }

  triggers = {
    source_hash = local.api_hash
  }
}

resource "docker_container" "api" {
  name    = var.api_container_name
  image   = docker_image.api.image_id
  restart = "unless-stopped"

  env = [
    "GEMINI_API_KEY=${var.gemini_api_key}",
    "OLLAMA_HOST=${var.ollama_url}",
    "DB_PATH=/app/var/assistant-soc.db",
    "GEMINI_RPM=${var.gemini_rpm}",
  ]

  volumes {
    volume_name    = docker_volume.data.name
    container_path = "/app/var"
  }

  # Aucun port publié : seul le frontend (nginx) joint l'API, par le nom « api » sur le réseau privé
  networks_advanced {
    name    = docker_network.app.name
    aliases = ["api"]
  }

  # L'image n'a pas curl : vérification de /api/health avec Python
  healthcheck {
    test         = ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
    interval     = "10s"
    timeout      = "5s"
    start_period = "10s"
    retries      = 3
  }

  # terraform apply attend que le conteneur soit sain
  wait         = true
  wait_timeout = 90
}

# --- Frontend : nginx ------------------------------------------------------------

resource "docker_image" "frontend" {
  name = "${var.frontend_image_name}:latest"

  build {
    context            = "${local.project_root}/frontend"
    use_legacy_builder = true
  }

  triggers = {
    source_hash = local.frontend_hash
  }
}

resource "docker_container" "frontend" {
  name    = var.frontend_container_name
  image   = docker_image.frontend.image_id
  restart = "unless-stopped"

  networks_advanced {
    name = docker_network.app.name
  }

  ports {
    internal = 80
    external = var.app_port
  }

  healthcheck {
    test         = ["CMD", "wget", "-q", "--spider", "http://127.0.0.1/"]
    interval     = "10s"
    timeout      = "5s"
    start_period = "5s"
    retries      = 3
  }

  wait         = true
  wait_timeout = 60

  # L'API doit exister avant nginx (nom « api » sur le réseau)
  depends_on = [docker_container.api]
}
