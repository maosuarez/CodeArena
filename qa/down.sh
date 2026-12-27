#!/usr/bin/env bash
# Apaga el stack de QA. Con --purge borra además dependencias, navegador y logs.
set -uo pipefail
QA="$(cd "$(dirname "$0")" && pwd)"
for w in qa-video-web qa-video-api qa-web qa-api qa-judge; do tmux kill-window -t "codearena:$w" 2>/dev/null; done
docker compose -f "$QA/compose.yml" down -v
if [[ "${1:-}" == "--purge" ]]; then
  rm -rf "$QA/node_modules" "$QA/video/node_modules" "$QA/.browsers" "$QA/.logs" "$QA/artifacts" "$QA/sim/__pycache__" "$QA/sim/judge_delay"
fi
