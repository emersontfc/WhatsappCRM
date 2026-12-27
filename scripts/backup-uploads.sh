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

# Cópia opcional para fora da VPS (Google Drive / Cloudflare R2 / S3 via rclone)
# Exemplo no cron:
#   RCLONE_REMOTE="gdrive:agentx-backups" RETENTION_DAYS=9 /home/ubuntu/WhatsappCRM/scripts/backup-uploads.sh
if [ -n "${RCLONE_REMOTE:-}" ]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "  -> A enviar backup para ${RCLONE_REMOTE}..."
    rclone copy "$BACKUP_DIR" "$RCLONE_REMOTE" --include "*-$STAMP.tar.gz"
    echo "  -> Upload off-site concluído."
  else
    echo "  -> AVISO: RCLONE_REMOTE definido, mas 'rclone' não está instalado."
  fi
fi

echo "[$(date -Is)] Backup concluído (retenção: ${RETENTION_DAYS} dias | pasta: $(du -sh "$BACKUP_DIR" | cut -f1))."
