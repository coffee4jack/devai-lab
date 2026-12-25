
terraform {
  required_version = ">= 1.4.0"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "3.9.0"
    }
  }
}

provider "docker" {
  host = "unix:///var/run/docker.sock"
}

# --------------------------------
# 1. IMAGEN DE OLLAMA
# --------------------------------

resource "docker_image" "ollama" {
  name         = "ollama/ollama:latest"
  keep_locally = true
}

# --------------------------------
# 2. VOLUMEN DEL MODELO
# --------------------------------

resource "docker_volume" "qwen_data" {
  name = "devai-qwen-data"
}

# --------------------------------
# 3. CONTENEDOR OLLAMA
# --------------------------------

resource "docker_container" "ollama" {
  name  = "devai-qwen"
  image = docker_image.ollama.image_id

  restart = "unless-stopped"

  # API de Ollama
  ports {
    internal = 11434
    external = 11434
    ip       = "0.0.0.0"
  }

  # Almacenamiento persistente
  mounts {
    type   = "volume"
    source = docker_volume.qwen_data.name
    target = "/root/.ollama"
  }

  # Configuración de memoria y concurrencia
  env = [
    "OLLAMA_HOST=0.0.0.0:11434",
    "OLLAMA_NUM_PARALLEL=1",
    "OLLAMA_MAX_LOADED_MODELS=1"
  ]

  command = ["serve"]
}

# --------------------------------
# 4. DESCARGAR MODELO
# --------------------------------

resource "terraform_data" "download_model" {

  triggers_replace = [
    docker_container.ollama.id
  ]

  provisioner "local-exec" {
    command = <<-EOT
      until docker exec devai-qwen ollama list >/dev/null 2>&1; do
        sleep 2
      done

      docker exec devai-qwen ollama pull qwen2.5-coder:1.5b
    EOT

    interpreter = ["/bin/sh", "-c"]
  }

  depends_on = [
    docker_container.ollama
  ]
}

# --------------------------------
# 5. INFORMACIÓN
# --------------------------------

output "ollama_api" {
  value = "http://localhost:11434"
}

output "container_name" {
  value = docker_container.ollama.name
}

output "model" {
  value = "qwen2.5-coder:1.5b"
}

output "persistent_volume" {
  value = docker_volume.qwen_data.name
}
