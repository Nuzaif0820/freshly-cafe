const path = require('node:path');
const { createStandaloneApp } = require('../../src/httpApp');

function createAdminApp(options = {}) {
  return createStandaloneApp({
    mode: 'admin',
    publicDir: options.publicDir || path.join(__dirname, 'public'),
    sharedCssPath: path.join(__dirname, '..', '..', 'public', 'styles.css'),
    sharedApiPath: path.join(__dirname, '..', '..', 'public', 'js', 'api.js'),
    dbPath: options.dbPath,
    enablePolling: options.enablePolling ?? true
  });
}

if (require.main === module) {
  const port = Number(process.env.ADMIN_PORT || process.env.PORT || 3001);
  const host = process.env.HOST || '0.0.0.0';
  createAdminApp()
    .then(({ server }) => {
      server.listen(port, host, () => {
        console.log(`Freshly Cafe Admin Portal running at http://127.0.0.1:${port}/`);
      });
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { createAdminApp };
