#!/usr/bin/env bash
# Actualiza desde GitHub y aplica Terraform.
set -euo pipefail
main() {
  cd "$(dirname "$(readlink -f "$0")")"
  exec 9>.deploy.lock
  flock -n 9 || { echo "Ya hay un despliegue en curso"; exit 0; }
  [ "${1:-}" = "--sin-pull" ] || git pull --ff-only
  terraform -chdir=infrastructure init -input=false
  terraform -chdir=infrastructure apply -input=false -auto-approve
}
main "$@"; exit
