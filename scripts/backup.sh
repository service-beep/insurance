#!/bin/bash
# Automatic backup script for the insurance management system.
# Can be called by cron for scheduled daily backups.
#
# Usage:
#   ./scripts/backup.sh
#
# Cron example (daily at 2:00 AM):
#   0 2 * * * cd /path/to/insurance-system && ./scripts/backup.sh >> backups/cron.log 2>&1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# Default to localhost:3000; override with BACKUP_API_URL env var
API_URL="${BACKUP_API_URL:-http://localhost:3000/api/backup}"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting backup..."

RESPONSE=$(curl -s -w "\n%{http_code}" -X POST "$API_URL")
HTTP_CODE=$(echo "$RESPONSE" | tail -n1)
BODY=$(echo "$RESPONSE" | sed '$d')

if [ "$HTTP_CODE" -eq 200 ]; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup completed successfully."
  echo "$BODY" | python3 -m json.tool 2>/dev/null || echo "$BODY"
else
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup failed with HTTP $HTTP_CODE"
  echo "$BODY"
  exit 1
fi
