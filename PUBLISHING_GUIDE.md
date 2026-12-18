# Freshly Cafe — Production Publishing Guide (Android, iOS & Web)

This guide explains how to publish the **Freshly Cafe Customer App** and **Freshly Cafe Admin App** to real customers on **Android (Google Play & Direct APK)**, **iOS (Apple App Store / TestFlight)**, and **Web / PWA**.

---

## 1. Host the Backend Online (`https://`)
Published mobile apps on customers' phones cannot reach `127.0.0.1`. Deploy the Node.js + SQLite backend first so you get live HTTPS URLs:

### Option A: One-Click Render Blueprint (`render.yaml`)
1. Push `freshly-cafe/` to GitHub.
2. In Render, select **New → Blueprint** and choose your repository (`render.yaml` configures `freshly-cafe-customer` and `freshly-cafe-admin` with persistent SQLite disks).
3. Note your live URLs, e.g. `https://freshly-cafe-customer.onrender.com` and `https://freshly-cafe-admin.onrender.com`.

### Option B: Docker / VPS (`Dockerfile`)
```bash
docker build -t freshly-cafe .
docker run -d -p 3000:3000 -p 3001:3001 -v freshly_data:/app/data freshly-cafe
```
Put Nginx/Caddy/Cloudflare HTTPS in front of ports `3000` (Customer) and `3001` (Admin).

> **Important Security Step:** After deploying, sign into the Admin App (`admin@freshlycafe.in` / `FreshlyAdmin@2026`) or update the admin password in `users` before sharing public URLs.

---

## 2. Build & Publish Android Apps (Google Play Store & Direct APK)
Signed release builds are already generated in `dist/android/`:
- **Customer APK (Direct Install):** `dist/android/freshly-cafe-customer-release.apk`
- **Customer Play Store Bundle:** `dist/android/freshly-cafe-customer-release.aab`
- **Admin APK (Staff Direct Install):** `dist/android/freshly-cafe-admin-release.apk`
- **Admin Play Store Bundle:** `dist/android/freshly-cafe-admin-release.aab`

To bake your live production `https://` backend URL into the APK/AAB before uploading to Google Play Console:
```powershell
cd mobile/freshly_customer
flutter build appbundle --release --dart-define=API_BASE_URL=https://YOUR-CUSTOMER-DOMAIN
flutter build apk --release --dart-define=API_BASE_URL=https://YOUR-CUSTOMER-DOMAIN

cd ../freshly_admin
flutter build appbundle --release --dart-define=API_BASE_URL=https://YOUR-ADMIN-DOMAIN
```

> **Back up your signing keys!** Your release keystores and `key.properties` are stored under `mobile/signing/` (`freshly-customer.jks`, `freshly-admin.jks`). Google Play requires the same upload key for all future app updates.

### Google Play Console Steps
1. Create a Google Play Developer account.
2. Create an app for **Freshly Cafe** (`in.freshlycafe.freshly_customer`), complete Store Listing, Privacy Policy, Data Safety, and upload `app-release.aab`.
3. Optionally publish **Freshly Cafe Admin** (`in.freshlycafe.freshly_admin`) on a Private/Internal Testing track for cafe staff only, or install `freshly-cafe-admin-release.apk` directly on staff Android devices.

---

## 3. Build & Publish iOS Apps (Apple App Store / TestFlight)
Apple requires macOS + Xcode to compile and sign iOS `.ipa` binaries. Everything in `mobile/freshly_customer/ios` and `mobile/freshly_admin/ios` is already configured.

### Option A: Automated Cloud iOS Build (GitHub Actions)
1. Push the repository to GitHub.
2. Open **Actions → Build Publishable Apps (Android, iOS, Web) → Run workflow**.
3. Enter your `customer_api_url` and `admin_api_url`.
4. Download the generated `ios-app-bundles` artifact (or configure Apple certificates in Xcode / Fastlane / Codemagic to upload directly to TestFlight).

### Option B: On a Mac with Xcode
```bash
cd mobile/freshly_customer
flutter pub get
flutter build ipa --release --dart-define=API_BASE_URL=https://YOUR-CUSTOMER-DOMAIN
```
Open Xcode Organizer or Transporter to upload the `.ipa` to **App Store Connect → TestFlight / App Store**.

---

## 4. Publish Web & Installable PWA
- **Integrated Node PWA (Recommended):** Hosting `apps/customer/server.js` and `apps/admin/server.js` immediately serves both installable PWAs (iPhone Safari *Share → Add to Home Screen* and Android Chrome *Install App*).
- **Flutter Web Static Bundles:** Pre-built static bundles are also available in `dist/web/customer/` and `dist/web/admin/`.
