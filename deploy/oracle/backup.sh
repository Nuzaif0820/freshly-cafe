#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/freshly-cafe"
BACKUP_DIR="${APP_DIR}/backups"
mkdir -p "${BACKUP_DIR}"

STAMP="$(date +%Y-%m-%d_%H-%M)"
DEST="${BACKUP_DIR}/freshly_cafe_${STAMP}.db"

node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync('${APP_DIR}/data/freshly_cafe.db'); db.exec(\"VACUUM INTO '${DEST}'\"); db.close();"

# Keep only the latest 14 daily backups
ls -1t "${BACKUP_DIR}"/freshly_cafe_*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
echo "Backup created: ${DEST}"
