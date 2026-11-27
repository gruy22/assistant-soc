locals {
  project_root = abspath("${path.module}/..")

  # Fichiers qui entrent dans l'image (même périmètre que .dockerignore). Leur empreinte
  # déclenche la reconstruction de l'image, puis le remplacement du conteneur.
  # (pas de motif {a,b} : fileset le refuse sous Windows ; pour le frontend, des motifs ciblés
  # évitent de parcourir node_modules/ et dist/)
  source_files = sort([
    for f in setunion(
      fileset(local.project_root, "api/**"),
      fileset(local.project_root, "data/**"),
      fileset(local.project_root, "frontend/*"),
      fileset(local.project_root, "frontend/src/**"),
      fileset(local.project_root, "frontend/public/**"),
      fileset(local.project_root, ".dockerignore"),
    ) : f
    if !startswith(f, "api/.venv/") && !strcontains(f, "__pycache__") && !endswith(f, ".env") && !strcontains(f, ".db")
  ])
  source_hash = sha1(join("", [for f in local.source_files : filesha1("${local.project_root}/${f}")]))
}

# Image construite par le Docker de la VM, à partir du code local
resource "docker_image" "api" {
  name = "${var.image_name}:latest"

  build {
    context    = local.project_root
    dockerfile = "api/Dockerfile"
    # Le builder buildx (défaut du provider 4.x) cherche un Docker local sous Windows au lieu
    # de passer par la connexion SSH du provider : le builder classique l'utilise bien.
    use_legacy_builder = true
  }

  triggers = {
    source_hash = local.source_hash
  }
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

resource "docker_container" "api" {
  name    = var.container_name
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

  ports {
    internal = 8000
    external = var.api_port
  }

  # L'image n'a pas curl : vérification de /health avec Python
  healthcheck {
    test         = ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"]
    interval     = "10s"
    timeout      = "5s"
    start_period = "10s"
    retries      = 3
  }

  # terraform apply attend que le conteneur soit sain
  wait         = true
  wait_timeout = 90
}
