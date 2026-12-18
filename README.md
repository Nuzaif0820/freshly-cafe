# Freshly Cafe — Customer & Admin Apps (Web/PWA, iOS & Android)

Full-stack online ordering suite for **Freshly Cafe** (Main Road, Near Zoom Supermarket, Kavradi Proper / Kandlur, Karnataka 576211), built with **zero fake data** and ready across **Browser / PWA (Desktop, iOS Safari, Android Chrome)** and **Native Flutter (iOS, Android, Web)**.

---

## 1. Web & Installable PWA Applications (Node.js + SQLite)
Two standalone applications sharing `data/freshly_cafe.db` and real-time SQLite `domain_events`:

- **Customer Ordering App ([apps/customer/server.js](apps/customer/server.js), Port `3000`):**
  - URL: `http://127.0.0.1:3000/` (or `http://<your-LAN-IP>:3000/` from iPhone/Android on the same Wi-Fi)
  - Includes `manifest.webmanifest`, service worker (`sw.js`), iOS `apple-mobile-web-app-capable` support, and sticky mobile bottom navigation.
  - Real Freshly Cafe menu (**18 categories, 115 items**), clean studio food photos, variant/add-on customization, Dine-In / Takeaway / Drive-Through / Delivery, customer account registration/login, live order tracking, and occasion inquiries.
- **Admin & Kitchen App ([apps/admin/server.js](apps/admin/server.js), Port `3001`):**
  - URL: `http://127.0.0.1:3001/` (or `http://<your-LAN-IP>:3001/` from iPhone/Android on the same Wi-Fi)
  - Separate Admin login (`admin@freshlycafe.in` / `FreshlyAdmin@2026` — change after first sign-in), live Kitchen Order Board, KOT printing, menu & image editor, stock toggles, store/delivery controls, promo code creator, and real-time analytics.

### Run Web / PWA Apps
```bash
npm start                 # Starts Customer (:3000) and Admin (:3001) on 0.0.0.0
npm run start:customer    # Customer App only
npm run start:admin       # Admin App only
npm test                  # Backend & isolation integration tests
```

---

## 2. Native iOS, Android & Web Flutter Apps (`mobile/`)
Two dedicated Flutter applications (`android`, `ios`, `web`) connecting to the Customer (`:3000`) and Admin (`:3001`) APIs with Bearer token authentication and configurable server URLs:

- **Customer App:** `mobile/freshly_customer` (`in.freshlycafe.freshly_customer`)
- **Admin App:** `mobile/freshly_admin` (`in.freshlycafe.freshly_admin`)

### Run Native Mobile / Web Builds
```bash
# Customer App
cd mobile/freshly_customer
flutter pub get
flutter run                # iOS / Android / Chrome
flutter build apk          # Android APK
flutter build ios          # iOS (on macOS with Xcode)
flutter build web          # Web bundle

# Admin App
cd mobile/freshly_admin
flutter pub get
flutter run
```
On physical iOS/Android devices over Wi-Fi, tap the server icon in the AppBar to enter your computer's LAN URL (e.g. `http://192.168.x.x:3000` for Customer, `http://192.168.x.x:3001` for Admin), or pass `--dart-define=API_BASE_URL=...`.
