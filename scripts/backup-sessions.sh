#!/usr/bin/env bash
# Daily backup of local Baileys WhatsApp sessions with 7-day retention.
# Suggested crontab (runs daily at 03:15 UTC):
#   15 3 * * * /home/ubuntu/WhatsappCRM/scripts/backup-sessions.sh >> /var/log/agentx-sessions-backup.log 2>&1

set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/WhatsappCRM}"
SRC_DIR="${SRC_DIR:-$APP_DIR/whatsapp_sessions_data}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups/whatsapp_sessions}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"

if [ ! -d "$SRC_DIR" ]; then
  echo "[$(date -Is)] Source directory not found: $SRC_DIR"
  exit 0
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
ARCHIVE="$BACKUP_DIR/sessions_${STAMP}.tar.gz"

tar -czf "$ARCHIVE" -C "$(dirname "$SRC_DIR")" "$(basename "$SRC_DIR")"
SIZE="$(du -h "$ARCHIVE" | cut -f1)"
echo "[$(date -Is)] Created backup: $ARCHIVE ($SIZE)"

# Remove backups older than RETENTION_DAYS
find "$BACKUP_DIR" -type f -name 'sessions_*.tar.gz' -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -Is)] Cleanup complete (retention: ${RETENTION_DAYS} days)."
