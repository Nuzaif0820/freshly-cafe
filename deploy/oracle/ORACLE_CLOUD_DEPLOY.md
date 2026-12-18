# Freshly Cafe — Oracle Cloud Always Free 24/7 Deployment Guide

Follow these steps to host **Freshly Cafe Customer App** and **Freshly Cafe Admin Partner Console** 24/7 for `$0/month` with automatic HTTPS so your laptop can stay completely off.

---

## Step 1: Create an Always Free Ubuntu VM on Oracle Cloud
1. Sign up at [cloud.oracle.com](https://www.oracle.com/cloud/free/) (Always Free tier).
2. Go to **Compute → Instances → Create Instance**:
   - **Name:** `freshly-cafe`
   - **Image:** `Ubuntu 22.04` or `Ubuntu 24.04`
   - **Shape:** **Always Free Eligible** (`VM.Standard.A1.Flex` ARM with 2 OCPUs / 12 GB RAM, or `VM.Standard.E2.1.Micro`)
   - **Networking:** Ensure **Assign a public IPv4 address** is checked.
   - **SSH Keys:** Download the private key (`ssh-key-*.key`).
3. Click **Create** and copy the VM's **Public IP** (e.g. `129.154.10.20`).

---

## Step 2: Open Ports in Oracle Cloud Firewall (Important!)
By default, Oracle Cloud blocks HTTP/HTTPS ports at the VCN level:
1. On your Instance details page, click the **Subnet** link → click the **Default Security List**.
2. Click **Add Ingress Rules** and add:
   - **Source CIDR:** `0.0.0.0/0`
   - **IP Protocol:** `TCP`
   - **Destination Port Range:** `80,443` *(optionally `80,443,3000,3001` for direct IP fallback)*
3. Click **Add Ingress Rules**.

---

## Step 3: Upload Project & Run the One-Command Setup
From your Windows PowerShell (in `c:\Users\Mohammed Nuzaif\Desktop\projects`):
```powershell
scp -i path\to\ssh-key.key -r freshly-cafe ubuntu@YOUR_VM_IP:~/freshly-cafe
ssh -i path\to\ssh-key.key ubuntu@YOUR_VM_IP
```

Once inside the Ubuntu VM:
```bash
cd ~/freshly-cafe
sudo bash deploy/oracle/setup.sh
```
*(Or pass your own domain names if you bought one: `sudo bash deploy/oracle/setup.sh order.freshlycafe.in admin.freshlycafe.in`)*

Without a custom domain, the script automatically generates free Let's Encrypt HTTPS URLs using `sslip.io`, for example:
- **Customer App:** `https://customer.129-154-10-20.sslip.io`
- **Admin Partner App:** `https://admin.129-154-10-20.sslip.io`

---

## Step 4: Rebuild Your Mobile Apps With the Live HTTPS URLs
Back on your Windows PC, bake those 24/7 HTTPS URLs into the Android & iOS apps before publishing to customers:
```powershell
cd freshly-cafe\mobile\freshly_customer
flutter build apk --release --dart-define=API_BASE_URL=https://customer.YOUR-DOMAIN
flutter build appbundle --release --dart-define=API_BASE_URL=https://customer.YOUR-DOMAIN

cd ..\freshly_admin
flutter build apk --release --dart-define=API_BASE_URL=https://admin.YOUR-DOMAIN
flutter build appbundle --release --dart-define=API_BASE_URL=https://admin.YOUR-DOMAIN
```
*(For iOS, pass the same `customer_api_url` and `admin_api_url` into the GitHub Actions workflow `.github/workflows/release-builds.yml` or `flutter build ipa --release` on macOS.)*

---

## Useful Maintenance Commands on the VM
- Check server status & logs:
  ```bash
  sudo systemctl status freshly-cafe
  sudo journalctl -u freshly-cafe -f
  ```
- Back up your SQLite database:
  ```bash
  cp /opt/freshly-cafe/data/freshly_cafe.db ~/freshly_backup_$(date +%F).db
  ```
- Change default admin password: Sign in at `https://admin...` with `admin@freshlycafe.in` / `FreshlyAdmin@2026` (or update in SQLite).
