const os = require('node:os');
const path = require('node:path');
const { createStandaloneApp } = require('./src/httpApp');
const { createCustomerApp } = require('./apps/customer/server');
const { createAdminApp } = require('./apps/admin/server');

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

function createCloudApp(options = {}) {
  return createStandaloneApp({
    mode: 'all',
    publicDir: path.join(__dirname, 'apps', 'customer', 'public'),
    adminPublicDir: path.join(__dirname, 'apps', 'admin', 'public'),
    sharedCssPath: path.join(__dirname, 'public', 'styles.css'),
    sharedApiPath: path.join(__dirname, 'public', 'js', 'api.js'),
    dbPath: options.dbPath,
    enablePolling: options.enablePolling ?? false
  });
}

async function main() {
  const host = process.env.HOST || '0.0.0.0';
  const singlePortMode =
    process.env.CLOUD_MODE === 'single' ||
    process.env.RENDER === 'true' ||
    Boolean(process.env.PORT);

  if (singlePortMode) {
    const port = Number(process.env.PORT || 3000);
    const { server, db } = await createCloudApp();
    server.listen(port, host, () => {
      console.log(`Freshly Cafe Cloud Server (${db.kind}) listening on port ${port}`);
      console.log(`  Customer App: http://127.0.0.1:${port}/`);
      console.log(`  Partner App:  http://127.0.0.1:${port}/partner/`);
    });
    return;
  }

  const customerPort = Number(process.env.CUSTOMER_PORT || 3000);
  const adminPort = Number(process.env.ADMIN_PORT || 3001);
  const [customerApp, adminApp] = await Promise.all([createCustomerApp(), createAdminApp()]);
  const lanIps = getLanIps();

  customerApp.server.listen(customerPort, host, () => {
    console.log(`Customer Application: http://127.0.0.1:${customerPort}/`);
    for (const ip of lanIps) console.log(`  Mobile/LAN Customer: http://${ip}:${customerPort}/`);
  });

  adminApp.server.listen(adminPort, host, () => {
    console.log(`Admin Application:    http://127.0.0.1:${adminPort}/`);
    for (const ip of lanIps) console.log(`  Mobile/LAN Admin:    http://${ip}:${adminPort}/`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start Freshly Cafe:', err);
    process.exit(1);
  });
}

module.exports = {
  createCustomerApp,
  createAdminApp,
  createCloudApp
};
