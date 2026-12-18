const path = require('node:path');
const { createStandaloneApp } = require('../../src/httpApp');

function createCustomerApp(options = {}) {
  return createStandaloneApp({
    mode: 'customer',
    publicDir: options.publicDir || path.join(__dirname, 'public'),
    sharedCssPath: path.join(__dirname, '..', '..', 'public', 'styles.css'),
    sharedApiPath: path.join(__dirname, '..', '..', 'public', 'js', 'api.js'),
    dbPath: options.dbPath,
    enablePolling: options.enablePolling ?? true
  });
}

if (require.main === module) {
  const port = Number(process.env.CUSTOMER_PORT || process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  createCustomerApp()
    .then(({ server }) => {
      server.listen(port, host, () => {
        console.log(`Freshly Cafe Customer App running at http://127.0.0.1:${port}/`);
      });
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { createCustomerApp };
