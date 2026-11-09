#!/usr/bin/env bash
# Start the SENTRIX backend on port 7860 and expose it to the internet with a free Cloudflare quick tunnel.
# The frontend (Vercel) then uses the printed https://<random>.trycloudflare.com address as NEXT_PUBLIC_API_URL.
# Ctrl+C stops both. A quick tunnel gets a NEW random address every time this script starts.
#
# backend/.env (git-ignored) should contain, besides HF_TOKEN:
#   ALLOWED_ORIGINS=https://<your-app>.vercel.app      (comma-separated; without it only localhost:3000 may call the API)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
PORT="${PORT:-7860}"
LOG_DIR="${TMPDIR:-/tmp}/sentrix-public"
mkdir -p "$LOG_DIR"
BACKEND_LOG="$LOG_DIR/backend.log"
TUNNEL_LOG="$LOG_DIR/cloudflared.log"
export PATH="$HOME/.local/bin:$PATH"

# --- preflight -------------------------------------------------------------
if [[ ! -x "$BACKEND/.venv/bin/uvicorn" ]]; then
  echo "Backend venv missing. Run: cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt" >&2
  exit 1
fi
if ! command -v cloudflared >/dev/null; then
  echo "cloudflared not found. Install it into ~/.local/bin (see README) and try again." >&2
  exit 1
fi
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo "Port $PORT is already in use. Stop whatever is running there first." >&2
  exit 1
fi

# ALLOWED_ORIGINS from backend/.env (a real environment variable wins). Only this one key is read here;
# the backend itself loads the rest of .env (HF_TOKEN, TRANSLATOR) at start-up.
if [[ -z "${ALLOWED_ORIGINS:-}" && -f "$BACKEND/.env" ]]; then
  ALLOWED_ORIGINS="$(grep -E '^[[:space:]]*ALLOWED_ORIGINS=' "$BACKEND/.env" | tail -1 | cut -d= -f2- \
                     | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^["'\'']//' -e 's/["'\'']$//')" || true
fi
if [[ -n "${ALLOWED_ORIGINS:-}" ]]; then
  export ALLOWED_ORIGINS
else
  echo "WARNING: ALLOWED_ORIGINS is not set in backend/.env – browsers on your Vercel site will be blocked by CORS." >&2
  echo "         Add a line like:  ALLOWED_ORIGINS=https://your-app.vercel.app" >&2
fi

# --- stop both on Ctrl+C / exit ----------------------------------------------
cleanup() {
  trap - INT TERM EXIT
  echo
  echo "Stopping SENTRIX public backend..."
  kill 0 2>/dev/null || true   # every process in this script's group
  wait 2>/dev/null || true
  echo "Stopped."
}
trap cleanup INT TERM EXIT

# --- backend -----------------------------------------------------------------
echo "Starting backend on port $PORT (log: $BACKEND_LOG) ..."
(cd "$BACKEND" && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$PORT" --workers 1 \
    --proxy-headers --forwarded-allow-ips='*') >"$BACKEND_LOG" 2>&1 &

for _ in $(seq 90); do
  curl -sf "http://127.0.0.1:$PORT/health" >/dev/null && break
  sleep 1
done
if ! curl -sf "http://127.0.0.1:$PORT/health" >/dev/null; then
  echo "Backend did not start. Last lines of $BACKEND_LOG:" >&2
  tail -20 "$BACKEND_LOG" >&2
  exit 1
fi
echo "Backend is up: http://localhost:$PORT/health"

# --- tunnel ------------------------------------------------------------------
echo "Starting Cloudflare quick tunnel (log: $TUNNEL_LOG) ..."
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" >"$TUNNEL_LOG" 2>&1 &

URL=""
for _ in $(seq 60); do
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -1 || true)"
  [[ -n "$URL" ]] && break
  sleep 1
done
if [[ -z "$URL" ]]; then
  echo "Could not get a trycloudflare.com address. Last lines of $TUNNEL_LOG:" >&2
  tail -20 "$TUNNEL_LOG" >&2
  exit 1
fi

# a new quick-tunnel address takes a few seconds to appear in DNS: wait until it really answers
echo "Got $URL – waiting until it answers ..."
READY=""
for _ in $(seq 45); do
  curl -sf -m 10 "$URL/health" >/dev/null && { READY=1; break; }
  sleep 2
done
[[ -z "$READY" ]] && echo "WARNING: $URL does not answer yet (DNS may still be propagating); try it again in a minute." >&2

cat <<EOF

==================================================================
  SENTRIX backend is public at:

    $URL

  Health:   $URL/health
  API docs: $URL/docs
  CORS allows: ${ALLOWED_ORIGINS:-localhost:3000 only}

  In Vercel set NEXT_PUBLIC_API_URL=$URL and redeploy
  (the address changes every time this script starts).
  Press Ctrl+C to stop.
==================================================================

EOF
echo "$URL" >"$LOG_DIR/public-url.txt"

wait
