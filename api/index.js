const { createCloudApp } = require('../server');

let appPromise = null;

function getApp() {
  if (!appPromise) {
    appPromise = createCloudApp({
      serverless: true,
      enablePolling: false,
      createServer: false
    }).catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

module.exports = async (req, res) => {
  try {
    const { handler } = await getApp();
    return await handler(req, res);
  } catch (err) {
    console.error('[vercel] Function error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: err.message || 'Internal server error' }));
    }
  }
};
