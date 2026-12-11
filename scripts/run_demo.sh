#!/usr/bin/env bash
# Serve the Privacy Vault SPA + API on one port. This script installs nothing.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND="$ROOT/frontend"
BACKEND="$ROOT/backend"
PORT="${PORT:-8000}"

need_build=0
if [ ! -f "$FRONTEND/dist/index.html" ]; then
  need_build=1
elif [ -n "$(find "$FRONTEND/src" -type f -newer "$FRONTEND/dist/index.html" -print -quit 2>/dev/null)" ]; then
  need_build=1
fi

if [ "$need_build" = "1" ]; then
  echo "[run_demo] frontend build is missing or stale; building..."
  ( cd "$FRONTEND" && npm run build )
else
  echo "[run_demo] frontend/dist is up to date"
fi

if [ -x "$ROOT/.venv/bin/python" ]; then
  PY="$ROOT/.venv/bin/python"
elif [ -x "$ROOT/.venv/Scripts/python.exe" ]; then
  PY="$ROOT/.venv/Scripts/python.exe"
elif [ -x "$BACKEND/venv/Scripts/python.exe" ]; then
  PY="$BACKEND/venv/Scripts/python.exe"
elif [ -x "$BACKEND/venv/bin/python" ]; then
  PY="$BACKEND/venv/bin/python"
else
  PY="python"
fi

export VAULT_SERVE_SPA=1
export VAULT_ADMIN_EMAILS="${VAULT_ADMIN_EMAILS:-head@vault.local}"
echo '[run_demo] SMTP must be available at 127.0.0.1:1025; MailHog inbox http://localhost:8025'
# Local demo default: in-memory stores. Override to use Supabase/Postgres.
export VAULT_DB_BACKEND="${VAULT_DB_BACKEND:-memory}"
export VAULT_BLOB_BACKEND="${VAULT_BLOB_BACKEND:-memory}"
echo "[run_demo] local:  http://localhost:$PORT"

# LAN IPv4 addresses (best effort; no installs).
if command -v hostname >/dev/null 2>&1; then
  for ip in $(hostname -I 2>/dev/null || true); do
    case "$ip" in
      *:*) : ;;
      *) echo "[run_demo] LAN:    http://$ip:$PORT" ;;
    esac
  done
fi
if command -v ipconfig >/dev/null 2>&1; then
  ipconfig 2>/dev/null | grep -i "IPv4" | sed 's/.*: //' | tr -d '\r' | while read -r ip; do
    [ -n "$ip" ] && echo "[run_demo] LAN:    http://$ip:$PORT"
  done
fi

echo "[run_demo] tunnel for a phone or second PC (run in a second terminal):"
echo "  cloudflared tunnel --url http://localhost:$PORT"
if command -v cloudflared >/dev/null 2>&1; then
  echo "[run_demo] cloudflared is installed. Run the command above to get an HTTPS URL."
else
  echo "[run_demo] cloudflared not found. Install it yourself; this script installs nothing."
fi

echo "[run_demo] starting uvicorn on 0.0.0.0:$PORT"
cd "$BACKEND"
exec "$PY" -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
