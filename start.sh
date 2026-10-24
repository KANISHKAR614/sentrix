#!/usr/bin/env bash
# Start the SENTRIX backend (port 8000) and frontend (port 3000) together.
# Ctrl+C stops both.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

# --- preflight -------------------------------------------------------------
if [[ ! -x "$BACKEND/.venv/bin/uvicorn" ]]; then
  echo "Backend venv missing. Run: cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt" >&2
  exit 1
fi
if [[ ! -d "$FRONTEND/node_modules" ]]; then
  echo "Frontend dependencies missing. Run: cd frontend && npm install" >&2
  exit 1
fi
for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Port $port is already in use. Stop whatever is running there first." >&2
    exit 1
  fi
done

# --- stop both servers on Ctrl+C / exit ------------------------------------
cleanup() {
  trap - INT TERM EXIT
  echo
  echo "Stopping SENTRIX..."
  kill 0 2>/dev/null || true   # signals every process in this script's group
  wait 2>/dev/null || true
  echo "Stopped."
}
trap cleanup INT TERM EXIT

# --- start ------------------------------------------------------------------
# Under WSL the Windows browser can't always reach WSL's "localhost", so listen on
# all interfaces and point the browser at the WSL IP instead.
HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
HOST_IP="${HOST_IP:-localhost}"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://$HOST_IP:$BACKEND_PORT}"

echo "Starting backend on port $BACKEND_PORT ..."
(cd "$BACKEND" && exec .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port "$BACKEND_PORT") &

echo "Starting frontend on port $FRONTEND_PORT ..."
(cd "$FRONTEND" && exec npm run dev -- --hostname 0.0.0.0 --port "$FRONTEND_PORT") &

# wait until both answer (max ~60 s)
for _ in $(seq 60); do
  if curl -sf "http://localhost:$BACKEND_PORT/api/health" >/dev/null &&
     curl -sf -o /dev/null "http://localhost:$FRONTEND_PORT/"; then
    echo
    echo "SENTRIX is running:"
    echo "  App:      http://$HOST_IP:$FRONTEND_PORT   (or http://localhost:$FRONTEND_PORT)"
    echo "  API docs: http://$HOST_IP:$BACKEND_PORT/docs"
    echo "Press Ctrl+C to stop both servers."
    break
  fi
  sleep 1
done

wait
