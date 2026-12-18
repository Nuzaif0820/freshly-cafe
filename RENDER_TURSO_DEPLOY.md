# Freshly Cafe — 100% Card-Free Cloud Deployment (Turso Free + Render Free)

Run **Freshly Cafe** online 24/7 with **zero credit card** required and permanent cloud SQLite storage.

---

## Step 1: Create Your Free Cloud Database on Turso (No Card)
1. Go to **[turso.tech](https://turso.tech/)** and click **Sign Up** using **Continue with GitHub** (or Google/Email).
2. Create a database (e.g., name: `freshly-cafe`, region: closest to India such as `ap-south-1` / Mumbai or Singapore).
3. On the database dashboard:
   - Copy the **Database URL** (`libsql://freshly-cafe-....turso.io`) -> this is your `TURSO_DATABASE_URL`.
   - Click **Create Token** (Read & Write, Never Expire) -> copy the token -> this is your `TURSO_AUTH_TOKEN`.

---

## Step 2: Push `freshly-cafe/` to GitHub
From `c:\Users\Mohammed Nuzaif\Desktop\projects\freshly-cafe`:
```powershell
git init
git add .
git commit -m "Freshly Cafe ready for Render + Turso"
# Create a new repo on github.com, then:
git remote add origin https://github.com/YOUR-USERNAME/freshly-cafe.git
git push -u origin main
```
*(Your private `.jks` signing keys and local `data/` folder are automatically excluded by `.gitignore`.)*

---

## Step 3: Deploy on Render Free (No Card)
1. Go to **[dashboard.render.com](https://dashboard.render.com/)** and sign in with **GitHub**.
2. Click **New + → Blueprint** and select your `freshly-cafe` GitHub repo (it reads `render.yaml` automatically).
3. Render will prompt for two environment variables—paste your Step 1 values:
   - **`TURSO_DATABASE_URL`**: `libsql://...`
   - **`TURSO_AUTH_TOKEN`**: `eyJ...`
4. Click **Apply** and wait ~1–2 minutes for the deploy to go **Live**!

You will get one permanent HTTPS URL (e.g. `https://freshly-cafe.onrender.com`):
- **Customer Ordering App & APK Download:** `https://freshly-cafe.onrender.com/`
- **Admin Partner Kitchen Console:** `https://freshly-cafe.onrender.com/partner/`

---

## Step 4: Bake the Cloud URL into Your Customer APK (Optional)
Once your Render URL is live, rebuild the Customer APK once on your PC so every customer who downloads it connects automatically without needing your laptop on:
```powershell
cd freshly-cafe\mobile\freshly_customer
flutter build apk --release --dart-define=API_BASE_URL=https://freshly-cafe.onrender.com
Copy-Item build\app\outputs\flutter-apk\app-release.apk ..\..\public\downloads\freshly-cafe-customer.apk -Force
```
Then `git add public/downloads/freshly-cafe-customer.apk && git commit -m "Update cloud APK" && git push` so customers can download the cloud-connected APK straight from your website (`https://freshly-cafe.onrender.com/downloads/freshly-cafe-customer.apk`)!

*(For your Admin phone app `freshly_admin`, tap the top-right server icon and enter `https://freshly-cafe.onrender.com` — or rebuild it with `--dart-define=API_BASE_URL=https://freshly-cafe.onrender.com`.)*
