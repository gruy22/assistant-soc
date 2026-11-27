output "api_url" {
  description = "URL de l'API"
  value       = "http://${var.vm_host}:${var.api_port}"
}

output "app_url" {
  description = "Interface React (chat, analyse des tickets, résultats)"
  value       = "http://${var.vm_host}:${var.api_port}/"
}

output "docs_url" {
  description = "Documentation interactive de l'API"
  value       = "http://${var.vm_host}:${var.api_port}/docs"
}

output "image_id" {
  description = "Image Docker déployée"
  value       = docker_image.api.image_id
}
