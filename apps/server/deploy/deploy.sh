#!/bin/sh
# The forced command of the CI key on the host: SSH_ORIGINAL_COMMAND is the image to run, stdin a
# short-lived ghcr.io token.
set -eu
ref=${SSH_ORIGINAL_COMMAND:-}
repo=ghcr.io/qaralabs/aqmoney-server
printf '%s' "$ref" | grep -Eqx "$repo:[0-9a-f]{40}" || { echo "usage: $repo:<git sha>" >&2; exit 2; }
DOCKER_HOST="unix:///run/user/$(id -u)/docker.sock"
export DOCKER_HOST
cfg=$(mktemp -d)
trap 'rm -rf "$cfg"' EXIT # the token never lands in ~/.docker
docker --config "$cfg" login ghcr.io -u ci --password-stdin >/dev/null
docker --config "$cfg" pull -q "$ref"

# Migrations only go forward, so the database is copied first. The last five copies are kept.
if [ -n "$(docker ps -q -f name='^aqmoney-server$' -f status=running)" ]; then
  docker exec aqmoney-server node -e '
    const fs = require("node:fs");
    const dir = "/data/backups";
    fs.mkdirSync(dir, { recursive: true });
    const name = new Date().toISOString().replace(/[:.]/g, "-");
    const { DatabaseSync } = require("node:sqlite");
    new DatabaseSync("/data/aqmoney.db").prepare("VACUUM INTO ?").run(`${dir}/${name}.db`);
    for (const old of fs.readdirSync(dir).sort().slice(0, -5)) fs.rmSync(`${dir}/${old}`);
  '
fi

docker tag "$ref" aqmoney-server:latest
cd "$HOME/aqmoney"
# --wait: until the image's health check passes
docker compose up -d --remove-orphans --wait --wait-timeout 120 || {
  docker logs --tail 50 aqmoney-server >&2
  exit 1
}
# Keep the running image and the one before it, for a rollback.
docker images "$repo" --format '{{.Repository}}:{{.Tag}}' | tail -n +3 | xargs -r docker rmi >/dev/null
docker image prune -f >/dev/null
echo "deployed $ref"
