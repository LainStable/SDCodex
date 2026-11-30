#!/usr/bin/env bash
set -euo pipefail

initial_build() {
  local mode="$1"
  local root
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  local env_file="$root/.env"
  local bootstrap_token=""

  need() {
    command -v "$1" >/dev/null 2>&1 || {
      echo "Missing required tool: $1" >&2
      exit 1
    }
  }

  need docker
  need openssl
  docker compose version >/dev/null
  docker info >/dev/null

  if docker container inspect sdcodex >/dev/null 2>&1; then
    echo "An sdcodex container already exists. This is an initial-install script; use the in-app updater for an existing installation." >&2
    exit 1
  fi
  if docker image inspect sdcodex:latest >/dev/null 2>&1; then
    echo "The sdcodex:latest image already exists. Refusing to replace an existing install image; use the in-app updater." >&2
    exit 1
  fi

  if [[ "$mode" == "gpu" ]]; then
    need nvidia-smi
    if ! nvidia-smi >/dev/null 2>&1; then
      echo "NVIDIA driver is unavailable. Install and verify the host driver before using this script." >&2
      exit 1
    fi
  fi

  if [[ ! -f "$env_file" ]]; then
    cp "$root/.env.example" "$env_file"
    chmod 600 "$env_file"
  fi

  set_env_value() {
    local key="$1"
    local value="$2"
    local temp_file
    temp_file="$(mktemp "${env_file}.tmp.XXXXXX")"
    awk -v key="$key" -v value="$value" '
      BEGIN { replaced = 0 }
      $0 ~ "^" key "=" {
        if (!replaced) {
          print key "=" value
          replaced = 1
        } else {
          print
        }
        next
      }
      { print }
      END {
        if (!replaced) print key "=" value
      }
    ' "$env_file" > "$temp_file"
    chmod 600 "$temp_file"
    mv "$temp_file" "$env_file"
  }

  if ! grep -Eq '^SECRET_KEY=[^[:space:]]+' "$env_file"; then
    set_env_value SECRET_KEY "$(openssl rand -hex 32)"
  fi

  if ! grep -Eq '^SDCODEX_BOOTSTRAP_TOKEN=[^[:space:]]+' "$env_file"; then
    bootstrap_token="$(openssl rand -hex 32)"
    set_env_value SDCODEX_BOOTSTRAP_TOKEN "$bootstrap_token"
  fi

  if [[ -n "$bootstrap_token" ]]; then
    echo "First-run administrator token (save this; it is also stored in .env):"
    echo "$bootstrap_token"
  else
    echo "Using the existing .env credentials. The first-run administrator token is in .env."
  fi

  cd "$root"
  local compose_files=(-f docker-compose.yml)
  if [[ "$mode" == "gpu" ]]; then
    compose_files+=(-f docker-compose.gpu.yml)
  fi

  echo "Building and starting SDCodex ($mode mode)..."
  docker compose "${compose_files[@]}" up -d --build
  local app_port="${SDCODEX_PORT:-$(sed -n 's/^SDCODEX_PORT=//p' "$env_file" | tail -n1)}"
  app_port="${app_port:-${PORT:-5000}}"
  echo "SDCodex is running at http://localhost:${app_port}"
  echo "Create the first administrator with the token above, then remove SDCODEX_BOOTSTRAP_TOKEN from .env and recreate the container with the same Compose files."
}
