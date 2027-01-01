#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/WhatsappCRM}"
IMAGE_NAME="whatsappcrm-agentx:latest"
PREV_TAG="whatsappcrm-agentx:prev"
SERVICE="agentx"
HEALTH_URL="http://127.0.0.1:3000/api/health"
MAX_WAIT_SECONDS=45

cd "$APP_DIR"

echo "==> [1/5] A atualizar código (git pull)..."
git pull origin main

echo "==> [2/5] A guardar imagem atual para rollback automático ($PREV_TAG)..."
if sudo docker image inspect "$IMAGE_NAME" >/dev/null 2>&1; then
  sudo docker tag "$IMAGE_NAME" "$PREV_TAG"
fi

echo "==> [3/5] A compilar nova imagem (site continua 100% online durante o build)..."
sudo docker compose build "$SERVICE"

echo "==> [4/5] A fazer troca rápida do container..."
sudo docker compose up -d --no-deps --force-recreate "$SERVICE"

echo "==> [5/5] A verificar saúde em $HEALTH_URL..."
for i in $(seq 1 "$MAX_WAIT_SECONDS"); do
  if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
    echo ""
    echo "OK: AgentX online e saudável após ${i}s!"
    exit 0
  fi
  printf "."
  sleep 1
done

echo ""
echo "ERRO: Nova versão não respondeu em ${MAX_WAIT_SECONDS}s! A reverter para $PREV_TAG..."
sudo docker compose logs --tail=30 "$SERVICE" || true

if sudo docker image inspect "$PREV_TAG" >/dev/null 2>&1; then
  sudo docker tag "$PREV_TAG" "$IMAGE_NAME"
  sudo docker compose up -d --no-deps --force-recreate "$SERVICE"
  echo "Rollback concluído para a versão anterior ($PREV_TAG)."
else
  echo "AVISO: Nenhuma imagem anterior encontrada para rollback."
fi
exit 1
