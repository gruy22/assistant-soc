# Aucune valeur secrète ici : les secrets se renseignent dans terraform.tfvars (ignoré par git)
# ou par des variables d'environnement TF_VAR_<nom>. Voir terraform.tfvars.example.

variable "vm_host" {
  description = "Adresse IP de la VM cible (VM Vagrant, IP fixe sur le NAT VMware)"
  type        = string
  default     = "192.168.116.50"
}

variable "vm_user" {
  description = "Utilisateur SSH de la VM (membre du groupe docker)"
  type        = string
  default     = "vagrant"
}

variable "ssh_private_key_path" {
  description = "Chemin de la clé privée SSH de la VM (relatif au dossier terraform/ ou absolu). Seul le chemin est configuré, jamais la clé."
  type        = string
  default     = "../vagrant/.vagrant/machines/default/vmware_desktop/private_key"
}

variable "gemini_api_key" {
  description = "Clé API Google Gemini"
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition     = length(trimspace(var.gemini_api_key)) > 0
    error_message = "gemini_api_key est vide : la renseigner dans terraform.tfvars ou dans TF_VAR_gemini_api_key."
  }
}

variable "ollama_url" {
  description = "URL d'Ollama vue depuis le conteneur (par défaut : Ollama de Windows, joignable depuis la VM via VMnet8)"
  type        = string
  default     = "http://192.168.116.1:11434"
}

variable "gemini_rpm" {
  description = "Requêtes Gemini par minute autorisées par l'API (15 = offre gratuite ; à augmenter avec une offre payante)"
  type        = number
  default     = 15

  validation {
    condition     = var.gemini_rpm >= 1
    error_message = "gemini_rpm doit valoir au moins 1."
  }
}

variable "app_port" {
  description = "Port de la VM sur lequel l'application est publiée (frontend nginx ; l'API passe par /api)"
  type        = number
  default     = 80
}

variable "network_name" {
  description = "Réseau Docker privé entre le frontend et l'API"
  type        = string
  default     = "assistant-soc"
}

variable "api_image_name" {
  description = "Nom de l'image Docker de l'API"
  type        = string
  default     = "assistant-soc-api"
}

variable "api_container_name" {
  description = "Nom du conteneur de l'API"
  type        = string
  default     = "assistant-soc-api"
}

variable "frontend_image_name" {
  description = "Nom de l'image Docker du frontend"
  type        = string
  default     = "assistant-soc-frontend"
}

variable "frontend_container_name" {
  description = "Nom du conteneur du frontend"
  type        = string
  default     = "assistant-soc-frontend"
}

variable "data_volume_name" {
  description = "Volume Docker de la base SQLite des analyses (persistant entre les déploiements)"
  type        = string
  default     = "assistant-soc-data"
}
