#!/bin/sh
set -eu
cd "$(dirname "$0")"
(cd backend && exec .venv/bin/uvicorn app.main:app --port 8000) &
api=$!
(cd frontend && exec node_modules/.bin/vite --host 127.0.0.1 --port 5173) &
ui=$!
trap 'kill "$api" "$ui" 2>/dev/null || true' EXIT
for attempt in $(seq 1 50); do
  if curl -fs --max-time 2 http://127.0.0.1:5173/ | grep -q '/src/main.tsx' &&
     curl -fs --max-time 2 http://127.0.0.1:5173/health | grep -qx '{"status":"ok"}'; then
    kill -0 "$api" "$ui"
    echo "Vite → FastAPI health check passed"
    exit 0
  fi
  kill -0 "$api" "$ui"
  sleep 0.2
done
exit 1
