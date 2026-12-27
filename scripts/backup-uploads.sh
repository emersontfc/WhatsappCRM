#!/usr/bin/env bash
# Backup automático dos ficheiros persistentes do AgentX (uploads + sessões WhatsApp)
# Uso sugerido no cron (todos os dias às 03:00):
#   0 3 * * * /home/ubuntu/WhatsappCRM/scripts/backup-uploads.sh >> /home/ubuntu/backups/agentx-backup.log 2>&1

set -euo pipefail

APP_DIR="${APP_DIR:-/home/ubuntu/WhatsappCRM}"
BACKUP_DIR="${BACKUP_DIR:-/home/ubuntu/backups/agentx}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H-%M-%S)"

mkdir -p "$BACKUP_DIR"

echo "[$(date -Is)] A iniciar backup AgentX..."

if [ -d "$APP_DIR/uploads" ]; then
  tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" -C "$APP_DIR" uploads
  echo "  -> uploads-$STAMP.tar.gz criado."
fi

if [ -d "$APP_DIR/whatsapp_sessions_data" ]; then
  tar -czf "$BACKUP_DIR/sessions-$STAMP.tar.gz" -C "$APP_DIR" whatsapp_sessions_data
  echo "  -> sessions-$STAMP.tar.gz criado."
fi

# Remove backups mais antigos que RETENTION_DAYS
find "$BACKUP_DIR" -name "*.tar.gz" -type f -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -Is)] Backup concluído (retenção: ${RETENTION_DAYS} dias)."
