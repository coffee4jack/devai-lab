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

locals {
  model   = "qwen2.5-coder:1.5b"
  web_dir = "${path.module}/../chat-website"
  web_files = setunion(
    fileset(local.web_dir, "src/**"),
    fileset(local.web_dir, "public/**"),
    ["Dockerfile", "nginx.conf", "index.html", "package.json", "package-lock.json", "vite.config.js"]
  )
}

resource "docker_network" "devai" {
  name = "devai-net"
}

# ---------- Ollama ----------
resource "docker_image" "ollama" {
  name         = "ollama/ollama:0.40.22"
  keep_locally = true
}

resource "docker_volume" "qwen_data" {
  name = "devai-qwen-data"
}

resource "docker_container" "ollama" {
  name         = "devai-qwen"
  image        = docker_image.ollama.image_id
  restart      = "unless-stopped"
  network_mode = "bridge"
  memory       = 2304
  memory_swap  = 3328

  networks_advanced {
    name = docker_network.devai.name
  }

  # Solo accesible desde el propio servidor
  ports {
    internal = 11434
    external = 11434
    ip       = "127.0.0.1"
  }

  mounts {
    type   = "volume"
    source = docker_volume.qwen_data.name
    target = "/root/.ollama"
  }

  env = [
    "OLLAMA_HOST=0.0.0.0:11434",
    "OLLAMA_NUM_PARALLEL=1",
    "OLLAMA_MAX_LOADED_MODELS=1",
    "OLLAMA_CONTEXT_LENGTH=2048",
    "OLLAMA_KEEP_ALIVE=10m",
  ]

  command = ["serve"]
}

resource "terraform_data" "download_model" {
  triggers_replace = [docker_container.ollama.id, local.model]

  provisioner "local-exec" {
    interpreter = ["/bin/sh", "-c"]
    command     = <<-EOT
      i=0
      until docker exec devai-qwen ollama list >/dev/null 2>&1; do
        i=$((i+1))
        [ "$i" -gt 60 ] && echo "Ollama no respondio" && exit 1
        sleep 2
      done
      docker exec devai-qwen ollama pull ${local.model}
    EOT
  }
}

# ---------- Web (Nginx) ----------
resource "docker_image" "web" {
  name = "devai-web:local"

  build {
    context = local.web_dir
  }

  triggers = {
    src = sha1(join("", [for f in sort(local.web_files) : filesha1("${local.web_dir}/${f}")]))
  }
}

resource "docker_container" "web" {
  name         = "devai-web"
  image        = docker_image.web.image_id
  restart      = "unless-stopped"
  network_mode = "bridge"
  memory       = 64
  memory_swap  = 128

  networks_advanced {
    name = docker_network.devai.name
  }

  ports {
    internal = 80
    external = 8080
  }
}

# ---------- n8n ----------
resource "docker_image" "n8n" {
  name         = "n8nio/n8n:2.49.9"
  keep_locally = true
}

resource "docker_volume" "n8n_data" {
  name = "devai-n8n-data"
}

resource "docker_container" "n8n" {
  name         = "devai-n8n"
  image        = docker_image.n8n.image_id
  restart      = "unless-stopped"
  network_mode = "bridge"
  memory       = 640
  memory_swap  = 1280

  networks_advanced {
    name = docker_network.devai.name
  }

  ports {
    internal = 5678
    external = 5678
  }

  mounts {
    type   = "volume"
    source = docker_volume.n8n_data.name
    target = "/home/node/.n8n"
  }

  env = [
    "N8N_SECURE_COOKIE=false", # HTTP en red local
    "N8N_DIAGNOSTICS_ENABLED=false",
    "NODE_OPTIONS=--max-old-space-size=512",
    "GENERIC_TIMEZONE=America/Tegucigalpa",
    "TZ=America/Tegucigalpa",
  ]
}

output "model" {
  value = local.model
}
