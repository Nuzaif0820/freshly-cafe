#!/usr/bin/env bash
set -euo pipefail

# Freshly Cafe — One-command Oracle Cloud Ubuntu Setup
# Usage:
#   sudo bash deploy/oracle/setup.sh [CUSTOMER_DOMAIN] [ADMIN_DOMAIN]
# If domains are omitted, automatic sslip.io HTTPS domains are generated from the VM's public IP.

APP_DIR="/opt/freshly-cafe"
SRC_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

echo "==> 1. Detecting public IP..."
PUBLIC_IP="$(curl -fsSL https://api.ipify.org || true)"
DASH_IP="${PUBLIC_IP//./-}"
CUSTOMER_DOMAIN="${1:-customer.${DASH_IP}.sslip.io}"
ADMIN_DOMAIN="${2:-admin.${DASH_IP}.sslip.io}"

echo "Customer URL: https://${CUSTOMER_DOMAIN}"
echo "Admin URL:    https://${ADMIN_DOMAIN}"

echo "==> 2. Installing Node.js 24 LTS & Caddy..."
apt-get update -y
apt-get install -y curl gnupg ca-certificates debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> 3. Copying Freshly Cafe into ${APP_DIR}..."
mkdir -p "${APP_DIR}"
cp -r "${SRC_DIR}/package.json" "${SRC_DIR}/server.js" "${SRC_DIR}/src" "${SRC_DIR}/apps" "${SRC_DIR}/public" "${APP_DIR}/"
mkdir -p "${APP_DIR}/data" "${APP_DIR}/backups" "${APP_DIR}/deploy/oracle"
cp "${SRC_DIR}/deploy/oracle/backup.sh" "${APP_DIR}/deploy/oracle/backup.sh"
chmod +x "${APP_DIR}/deploy/oracle/backup.sh"
chown -R ubuntu:ubuntu "${APP_DIR}"

cat >/etc/cron.d/freshly-cafe-backup <<'EOF'
0 3 * * * ubuntu /opt/freshly-cafe/deploy/oracle/backup.sh >/var/log/freshly-cafe-backup.log 2>&1
EOF

echo "==> 4. Opening Ubuntu iptables ports (80, 443, 3000, 3001)..."
for port in 80 443 3000 3001; do
  iptables -C INPUT -p tcp --dport "${port}" -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -m state --state NEW -p tcp --dport "${port}" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save || true
fi

echo "==> 5. Installing systemd service..."
cp "${SRC_DIR}/deploy/oracle/freshly-cafe.service" /etc/systemd/system/freshly-cafe.service
systemctl daemon-reload
systemctl enable freshly-cafe
systemctl restart freshly-cafe

echo "==> 6. Configuring Caddy HTTPS..."
cp "${SRC_DIR}/deploy/oracle/Caddyfile" /etc/caddy/Caddyfile
mkdir -p /etc/systemd/system/caddy.service.d
cat >/etc/systemd/system/caddy.service.d/domains.conf <<EOF
[Service]
Environment="CUSTOMER_DOMAIN=${CUSTOMER_DOMAIN}"
Environment="ADMIN_DOMAIN=${ADMIN_DOMAIN}"
EOF
systemctl daemon-reload
systemctl enable caddy
systemctl restart caddy

echo ""
echo "======================================================"
echo "Freshly Cafe is LIVE 24/7 on Oracle Cloud!"
echo "Customer App (Web/PWA & API): https://${CUSTOMER_DOMAIN}"
echo "Admin App    (Web/PWA & API): https://${ADMIN_DOMAIN}"
echo "======================================================"
