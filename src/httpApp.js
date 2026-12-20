const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('./db');
const { EventHub } = require('./events');
const { createApiHandler } = require('./routes');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive'
};

async function createStandaloneApp({
  mode,
  publicDir,
  adminPublicDir,
  sharedCssPath,
  sharedApiPath,
  dbPath,
  enablePolling = true,
  serverless = process.env.VERCEL === '1',
  createServer = true
}) {
  const rootDir = fs.existsSync(path.join(__dirname, '..', 'public'))
    ? path.join(__dirname, '..')
    : process.cwd();
  const resolvedDbPath = dbPath || path.join(rootDir, 'data', 'freshly_cafe.db');
  const db = await createDatabase(resolvedDbPath);
  const hub = new EventHub(db);
  if (enablePolling && !serverless) hub.startPolling(db.kind === 'turso' ? 2500 : 700);
  const handleApi = createApiHandler(db, hub, { mode, serverless });

  const sharedImagesDir = path.join(rootDir, 'public', 'images');
  const sharedDownloadsDir = path.join(rootDir, 'public', 'downloads');

  const requestHandler = async (req, res) => {
    try {
      const origin = req.headers.origin;
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }

      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      if (urlObj.pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: true, db: db.kind, serverless: Boolean(serverless) }));
      }

      if (urlObj.pathname.startsWith('/api/')) {
        const result = await handleApi(req, res, urlObj);
        await hub.flushPending();
        return result;
      }

      let relPath = decodeURIComponent(urlObj.pathname);

      // In combined cloud mode, /partner serves the Admin Partner Console
      if (mode === 'all' && relPath === '/partner') {
        res.writeHead(302, { Location: '/partner/' });
        return res.end();
      }

      let activePublicDir = publicDir;
      if (mode === 'all' && adminPublicDir && relPath.startsWith('/partner/')) {
        activePublicDir = adminPublicDir;
        relPath = relPath.slice('/partner'.length);
        if (relPath === '/manifest.webmanifest') {
          const manifestPath = path.join(adminPublicDir, 'manifest.webmanifest');
          const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          raw.start_url = '/partner/';
          res.writeHead(200, { 'Content-Type': MIME_TYPES['.webmanifest'] });
          return res.end(JSON.stringify(raw));
        }
      }

      if (relPath === '/') relPath = '/index.html';

      let fullPath = null;
      if (relPath === '/styles.css' && sharedCssPath && fs.existsSync(sharedCssPath)) {
        fullPath = sharedCssPath;
      } else if (relPath === '/js/api.js' && sharedApiPath && fs.existsSync(sharedApiPath)) {
        fullPath = sharedApiPath;
      } else if (relPath.startsWith('/images/')) {
        const safeImg = path.normalize(relPath.slice('/images/'.length)).replace(/^(\.\.[/\\])+/, '');
        const candidateImg = path.join(sharedImagesDir, safeImg);
        if (candidateImg.startsWith(sharedImagesDir) && fs.existsSync(candidateImg) && !fs.statSync(candidateImg).isDirectory()) {
          fullPath = candidateImg;
        }
      } else if ((mode === 'customer' || mode === 'all') && relPath.startsWith('/downloads/')) {
        const safeDl = path.normalize(relPath.slice('/downloads/'.length)).replace(/^(\.\.[/\\])+/, '');
        const candidateDl = path.join(sharedDownloadsDir, safeDl);
        if (candidateDl.startsWith(sharedDownloadsDir) && fs.existsSync(candidateDl) && !fs.statSync(candidateDl).isDirectory()) {
          fullPath = candidateDl;
        }
      }

      if (!fullPath) {
        const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
        const candidate = path.join(activePublicDir, safePath);
        if (candidate.startsWith(activePublicDir) && fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()) {
          fullPath = candidate;
        } else {
          fullPath = path.join(activePublicDir, 'index.html');
        }
      }

      const ext = path.extname(fullPath).toLowerCase();
      const extraHeaders = {};
      if (ext === '.apk') {
        extraHeaders['Content-Disposition'] = `attachment; filename="${path.basename(fullPath)}"`;
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
        ...extraHeaders
      });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      console.error(`[${mode}] Server error:`, err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Internal server error' }));
      }
    }
  };

  const server = createServer ? http.createServer(requestHandler) : null;
  if (server) {
    server.on('close', () => {
      hub.stopPolling();
    });
  }

  return { server, handler: requestHandler, db, hub };
}

module.exports = { createStandaloneApp };
