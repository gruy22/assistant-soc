output "app_url" {
  description = "Interface React (chat, analyse des tickets, résultats, statistiques)"
  value       = "http://${var.vm_host}${var.app_port == 80 ? "" : ":${var.app_port}"}/"
}

output "api_url" {
  description = "Base de l'API, relayée par le frontend (le conteneur de l'API n'est pas exposé)"
  value       = "http://${var.vm_host}${var.app_port == 80 ? "" : ":${var.app_port}"}/api"
}

output "docs_url" {
  description = "Documentation interactive de l'API"
  value       = "http://${var.vm_host}${var.app_port == 80 ? "" : ":${var.app_port}"}/api/docs"
}

output "api_image_id" {
  description = "Image Docker de l'API déployée"
  value       = docker_image.api.image_id
}

output "frontend_image_id" {
  description = "Image Docker du frontend déployée"
  value       = docker_image.frontend.image_id
}
