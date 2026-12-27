const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.join(__dirname, '..');
const outDir = path.join(rootDir, '.vercel_public');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 1. Customer frontend -> /
fs.cpSync(path.join(rootDir, 'apps', 'customer', 'public'), outDir, { recursive: true });

// 2. Admin partner frontend -> /partner/
const partnerDir = path.join(outDir, 'partner');
fs.cpSync(path.join(rootDir, 'apps', 'admin', 'public'), partnerDir, { recursive: true });

const adminManifestPath = path.join(partnerDir, 'manifest.webmanifest');
if (fs.existsSync(adminManifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(adminManifestPath, 'utf8'));
  manifest.start_url = '/partner/';
  fs.writeFileSync(adminManifestPath, JSON.stringify(manifest, null, 2));
}

// 3. Shared CSS, API client, images, and downloadable APKs -> / (and shared api.js into /partner/js/)
fs.cpSync(path.join(rootDir, 'public'), outDir, { recursive: true });
fs.copyFileSync(path.join(rootDir, 'public', 'js', 'api.js'), path.join(partnerDir, 'js', 'api.js'));

console.log('Built Vercel static output in', outDir);
