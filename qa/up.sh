#!/usr/bin/env bash
# Levanta el stack de QA: Mongo y MQTT en Docker; juez simulado, backend y
# frontend en ventanas qa-* de la sesión tmux "codearena".
# Uso: qa/up.sh [--build]   (--build recompila el frontend apuntando al stack de QA)
set -euo pipefail
QA="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$QA")"; PY="$ROOT/backend/.venv/bin/python"
mkdir -p "$QA/.logs"
docker compose -f "$QA/compose.yml" up -d
if [[ "${1:-}" == "--build" ]]; then
  (cd "$ROOT/frontend" && NEXT_PUBLIC_BASE_URL=/backend \
    NEXT_PUBLIC_MQTT_WS_URL=ws://127.0.0.1:18084/mqtt npm run build)
fi
tmux has-session -t codearena 2>/dev/null || tmux new-session -d -s codearena
# Un servidor ya encendido seguiría con el build anterior.
[[ "${1:-}" != "--build" ]] || tmux kill-window -t codearena:qa-web 2>/dev/null || true
win() {
  tmux list-windows -t codearena -F '#W' | grep -qx "$1" && return 0
  tmux new-window -d -t codearena: -n "$1" "$2 2>&1 | tee '$QA/.logs/$1.log'"
}
win qa-judge "cd '$QA/sim' && '$PY' -m uvicorn fake_judge:app --port 18090"
win qa-api "cd '$QA/sim' && '$PY' launch.py '$ROOT/backend' 8000"
win qa-web "cd '$ROOT/frontend' && BACKEND_INTERNAL_URL=http://127.0.0.1:8000 npx next start -H 127.0.0.1 -p 3000"
for url in http://127.0.0.1:18090/stats http://127.0.0.1:8000/health http://127.0.0.1:3000/; do
  curl -sf --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "$url" && echo "OK $url"
done
