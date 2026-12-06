#!/bin/sh
# Runs in the one-shot n8n-init container before n8n starts (see docker-compose.yml).
# 1. Builds n8n credentials from the secrets in n8n/.env, imports them (n8n
#    encrypts them at rest with its own key) and deletes the plaintext file.
# 2. Imports the workflows in n8n/workflows and activates the ones marked active.
# Running it again updates the credentials and resets the workflows to the
# versions in the repository.
set -eu

: "${N8N_WEBHOOK_SECRET:?is not set. Run npm run setup or fill in n8n/.env}"
: "${AUTOMATION_API_SECRET:?is not set. Run npm run setup or fill in n8n/.env}"

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT INT TERM

# n8n 3 keeps its data-encryption keys in its database, and only `n8n start`
# creates them. On a fresh volume, start n8n once in the background so it runs
# its migrations and creates the keys, then stop it before importing.
marker=/home/node/.n8n/.lendloop-initialised
if [ ! -f "$marker" ]; then
  echo "First run: letting n8n initialise its database and encryption keys..."
  n8n start >"$workdir/first-start.log" 2>&1 &
  pid=$!
  tries=0
  until grep -q "Editor is now accessible" "$workdir/first-start.log"; do
    tries=$((tries + 1))
    if [ "$tries" -gt 180 ] || ! kill -0 "$pid" 2>/dev/null; then
      echo "n8n did not finish starting:" >&2
      tail -n 40 "$workdir/first-start.log" >&2
      exit 1
    fi
    sleep 1
  done
  kill -TERM "$pid"
  wait "$pid" || true
  touch "$marker"
fi

node /opt/lendloop/init/credentials.mjs > "$workdir/credentials.json"
n8n import:credentials --input="$workdir/credentials.json"
rm -f "$workdir/credentials.json"

n8n import:workflow --separate --input=/opt/lendloop/workflows

# Publish (activate) the workflows marked "active" in their JSON. That includes
# the error workflow: n8n only runs an error workflow that is published.
for file in /opt/lendloop/workflows/*.json; do
  id="$(node -e 'const w = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (w.active) process.stdout.write(w.id);' "$file")"
  if [ -n "$id" ]; then
    n8n publish:workflow --id="$id"
  fi
done
echo "LendLoop credentials and workflows imported."
