#!/usr/bin/env bash
# Run from the repository root in an isolated Codex Cloud checkout.
set -euo pipefail

case "${1:-}" in
  install|db) ;;
  *) echo "Usage: bash scripts/codex-cloud.sh install|db" >&2; exit 2 ;;
esac

if [[ $(node -p 'process.versions.node') != "$(cat .nvmrc)" ]] ||
   [[ "pnpm@$(pnpm --version)" != "$(node -p 'require("./package.json").packageManager')" ]]; then
  echo "Select Node from .nvmrc and pnpm from package.json before setup." >&2
  exit 1
fi

# Never follow a remote Docker context or use the developer's Compose volume.
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH
docker_local=(docker --host=unix:///var/run/docker.sock)
"${docker_local[@]}" info --format '{{.ServerVersion}}'
compose=("${docker_local[@]}" compose -f compose.yaml -p deeg-cloud)

if [[ $1 == install ]]; then
  pnpm install --frozen-lockfile
  pnpm exec playwright install --with-deps --only-shell chromium
  # Compose requires a value even for pull. No database or credentials in setup.
  POSTGRES_PASSWORD=unused "${compose[@]}" --env-file /dev/null pull db
  exit 0
fi

if [[ -n ${DATABASE_URL:-} || -n ${POSTGRES_PASSWORD:-} || -L .env.local ]]; then
  echo "Use a clean cloud checkout without database overrides." >&2
  exit 1
fi
# Only reuse credentials generated for this disposable cloud database.
if [[ -e .env.local ]]; then
  node -e '
    const { DATABASE_URL, POSTGRES_PASSWORD } = require("node:util").parseEnv(
      require("node:fs").readFileSync(".env.local", "utf8")
    );
    if (!/^[a-f0-9]{64}$/.test(POSTGRES_PASSWORD ?? "") ||
        DATABASE_URL !== "postgresql://deeg:" + POSTGRES_PASSWORD + "@127.0.0.1:5433/deeg") {
      throw new Error("Unexpected cloud database settings");
    }'
else
  node scripts/local-env.mjs
fi
"${compose[@]}" --env-file .env.local up -d --wait db
