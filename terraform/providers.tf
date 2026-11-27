# Docker de la VM piloté à distance par SSH : Terraform y construit l'image et lance le conteneur.
provider "docker" {
  host = "ssh://${var.vm_user}@${var.vm_host}:22"
  ssh_opts = [
    "-i", abspath(var.ssh_private_key_path),
    "-o", "IdentitiesOnly=yes",
    "-o", "StrictHostKeyChecking=accept-new",
  ]
}
