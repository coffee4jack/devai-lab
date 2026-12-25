#!/usr/bin/env bash
# Instalación completa. Ejecutar con: bash instalar.sh  (sin sudo)
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
REPO="$PWD"
fallo() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || fallo "no lo ejecutes con sudo"
for c in docker terraform git flock ssh-keygen; do
  command -v "$c" >/dev/null || fallo "falta $c"
done
docker info >/dev/null 2>&1 || fallo "tu usuario no puede usar Docker: sudo usermod -aG docker $USER, cierra sesión y vuelve a entrar"

libre=$(df -BG --output=avail / | tail -1 | tr -dc '0-9')
[ "$libre" -ge 15 ] || echo "AVISO: solo ${libre} GB libres; se recomiendan 15 GB"

if [ -z "$(swapon --show --noheadings)" ]; then
  echo "Creando 2 GB de swap (pedirá tu contraseña)"
  [ ! -e /swapfile ] || fallo "/swapfile ya existe pero no está activo; revísalo"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

bash deploy.sh --sin-pull

# Llave para n8n: SOLO puede ejecutar deploy.sh
KEY="$HOME/.ssh/devai_n8n"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C devai-n8n -f "$KEY"
touch "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys"
grep -qF "$(cut -d' ' -f2 "$KEY.pub")" "$HOME/.ssh/authorized_keys" ||
  printf '\nrestrict,command="bash %s/deploy.sh" %s\n' "$REPO" "$(cat "$KEY.pub")" >> "$HOME/.ssh/authorized_keys"

IP=$(hostname -I | awk '{print $1}')
cat <<FIN

LISTO
  Chat: http://$IP:8080
  n8n:  http://$IP:5678

Último paso en n8n (una sola vez):
  1. Crea tu cuenta de administrador.
  2. Importa el archivo n8n/despliegue.json (está en tu repo).
  3. En el nodo "Desplegar", crea una credencial SSH con llave privada:
     Host: $IP   Puerto: 22   Usuario: $USER
     Llave: el resultado de  cat $KEY
  4. Prueba el flujo y actívalo (Publish).
FIN
