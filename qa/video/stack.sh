#!/usr/bin/env bash
# API y web propias del video (8010 y 3010), con su base codearena_video, en la sesión tmux "codearena".
# Necesita antes qa/up.sh. Uso: qa/video/stack.sh [down]
set -euo pipefail
QA="$(cd "$(dirname "$0")/.." && pwd)"; ROOT="$(dirname "$QA")"; PY="$ROOT/backend/.venv/bin/python"
if [[ "${1:-}" == "down" ]]; then for w in qa-video-api qa-video-web; do tmux kill-window -t "codearena:$w" 2>/dev/null || true; done; exit; fi
win() { tmux list-windows -t codearena -F '#W' | grep -qx "$1" || tmux new-window -d -t codearena: -n "$1" "$2 2>&1 | tee '$QA/.logs/$1.log'"; }
win qa-video-api "cd '$QA/sim' && MONGO_DB=codearena_video '$PY' launch.py '$ROOT/backend' 8010"
win qa-video-web "cd '$ROOT/frontend' && BACKEND_INTERNAL_URL=http://127.0.0.1:8010 npx next start -H 127.0.0.1 -p 3010"
for url in http://127.0.0.1:8010/health http://127.0.0.1:3010/; do curl -sf --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "$url" && echo "OK $url"; done
