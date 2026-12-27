const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { createDatabase } = require('../src/db');
const { EventHub } = require('../src/events');
const { createApiHandler } = require('../src/routes');

async function createHarness(mode = 'all', existingDb = null) {
  const db = existingDb || (await createDatabase(':memory:'));
  const hub = new EventHub(db);
  const handleApi = createApiHandler(db, hub, { mode });

  async function reqRaw(urlPath, { method = 'GET', body, cookie } = {}) {
    const payload = body ? JSON.stringify(body) : '';
    const req = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
    req.method = method;
    req.url = urlPath;
    req.headers = {
      host: 'localhost',
      'content-type': 'application/json'
    };
    if (cookie) req.headers.cookie = cookie;

    let status = 200;
    let headers = {};
    const chunks = [];

    const res = {
      writeHead(code, hdrs = {}) {
        status = code;
        headers = { ...headers, ...hdrs };
      },
      write(chunk) {
        chunks.push(Buffer.from(chunk));
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.from(chunk));
      }
    };

    const urlObj = new URL(urlPath, 'http://localhost');
    await handleApi(req, res, urlObj);
    await hub.flushPending();

    const rawBody = Buffer.concat(chunks).toString('utf8');
    const setCookieHeader = headers['Set-Cookie'];
    const setCookie = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
      ? [setCookieHeader]
      : [];

    return { status, headers, rawBody, setCookie };
  }

  async function reqJson(urlPath, opts = {}) {
    const res = await reqRaw(urlPath, opts);
    return {
      status: res.status,
      data: res.rawBody ? JSON.parse(res.rawBody) : {},
      setCookie: res.setCookie
    };
  }

  return { db, reqJson, reqRaw };
}

test('Freshly Cafe menu seed includes all 18 categories and per-item SVG images', async (t) => {
  const { db, reqJson, reqRaw } = await createHarness('customer');
  t.after(() => db.close());

  const boot = await reqJson('/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.settings.cafeName, 'Freshly Cafe');
  assert.equal(boot.data.categories.length, 18);

  const menu = await reqJson('/api/menu');
  assert.equal(menu.status, 200);
  assert.ok(menu.data.items.length >= 110);

  for (const it of menu.data.items) {
    assert.ok(
      it.imageUrl.startsWith('/images/simple/') ||
        it.imageUrl.startsWith('/images/menu/') ||
        it.imageUrl.startsWith('/api/item-image/'),
      `Missing imageUrl for ${it.name}`
    );
  }

  const falooda = menu.data.items.find((i) => i.name === 'Royal Falooda');
  assert.ok(falooda);
  assert.equal(falooda.price, 100);
  assert.equal(falooda.imageUrl, '/images/simple/falooda.jpg');

  // Verify fallback SVG image endpoint also still renders clean minimalist SVG
  const svgFallback = await reqRaw(`/api/item-image/${falooda.id}.svg`);
  assert.equal(svgFallback.status, 200);
  assert.equal(svgFallback.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
  assert.ok(svgFallback.rawBody.includes('<svg'));
});

test('Separate Customer App and Admin App strictly isolate APIs and auth', async (t) => {
  const sharedDb = await createDatabase(':memory:');
  const customerApp = await createHarness('customer', sharedDb);
  const adminApp = await createHarness('admin', sharedDb);
  t.after(() => sharedDb.close());

  // Customer app blocks admin endpoints entirely (404)
  const adminLoginOnCustApp = await customerApp.reqJson('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'admin@freshlycafe.in', password: 'FreshlyAdmin@2026' }
  });
  assert.equal(adminLoginOnCustApp.status, 404);

  const adminOrdersOnCustApp = await customerApp.reqJson('/api/admin/orders');
  assert.equal(adminOrdersOnCustApp.status, 404);

  // Register a real customer first for role-isolation checks
  const regCust = await customerApp.reqJson('/api/auth/customer/register', {
    method: 'POST',
    body: {
      name: 'Test Customer',
      email: 'testcust@example.com',
      phone: '9876543210',
      password: 'password123'
    }
  });
  assert.equal(regCust.status, 201);

  // Admin app blocks customer checkout endpoints entirely (404)
  const custLoginOnAdminApp = await adminApp.reqJson('/api/auth/customer/login', {
    method: 'POST',
    body: { email: 'testcust@example.com', password: 'password123' }
  });
  assert.equal(custLoginOnAdminApp.status, 404);

  const placeOrderOnAdminApp = await adminApp.reqJson('/api/orders', { method: 'POST', body: {} });
  assert.equal(placeOrderOnAdminApp.status, 404);

  // Customer login on Customer App rejects admin credentials
  const badCust = await customerApp.reqJson('/api/auth/customer/login', {
    method: 'POST',
    body: { email: 'admin@freshlycafe.in', password: 'FreshlyAdmin@2026' }
  });
  assert.equal(badCust.status, 403);

  // Admin login on Admin App rejects customer credentials
  const badAdmin = await adminApp.reqJson('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'testcust@example.com', password: 'password123' }
  });
  assert.equal(badAdmin.status, 403);

  // Valid admin session works on Admin App
  const adminLogin = await adminApp.reqJson('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'admin@freshlycafe.in', password: 'FreshlyAdmin@2026' }
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.setCookie[0].split(';')[0];

  const adminBoot = await adminApp.reqJson('/api/admin/bootstrap', { cookie: adminCookie });
  assert.equal(adminBoot.status, 200);
  assert.equal(adminBoot.data.admin.role, 'admin');
});

test('Cross-app flow: Customer places order on Customer App, Admin processes it & edits item image on Admin App', async (t) => {
  const sharedDb = await createDatabase(':memory:');
  const customerApp = await createHarness('customer', sharedDb);
  const adminApp = await createHarness('admin', sharedDb);
  t.after(() => sharedDb.close());

  const reg = await customerApp.reqJson('/api/auth/customer/register', {
    method: 'POST',
    body: {
      name: 'Riya Naik',
      email: 'riya@example.com',
      phone: '9988776655',
      password: 'password123',
      defaultAddress: 'Kandlur Junction, Kavradi'
    }
  });
  assert.equal(reg.status, 201);
  const custCookie = reg.setCookie[0].split(';')[0];

  const menu = await customerApp.reqJson('/api/menu');
  const bbqPizza = menu.data.items.find((i) => i.name === 'Chicken Barbeque Pizza');
  const royalFalooda = menu.data.items.find((i) => i.name === 'Royal Falooda');

  // Admin logs into Admin App and creates a promo code before customer orders
  const adminLogin = await adminApp.reqJson('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'admin@freshlycafe.in', password: 'FreshlyAdmin@2026' }
  });
  const adminCookie = adminLogin.setCookie[0].split(';')[0];

  const promoRes = await adminApp.reqJson('/api/admin/promos', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      code: 'OPEN10',
      description: '10% off launch offer',
      discountType: 'percent',
      discountValue: 10,
      minOrder: 199
    }
  });
  assert.equal(promoRes.status, 201);

  const orderRes = await customerApp.reqJson('/api/orders', {
    method: 'POST',
    cookie: custCookie,
    body: {
      fulfillmentType: 'delivery',
      noContactDelivery: true,
      deliveryAddress: 'Near Zoom Supermarket, Kandlur',
      paymentMethod: 'upi',
      promoCode: 'OPEN10',
      items: [
        {
          menuItemId: bbqPizza.id,
          variantName: 'Large',
          addons: ['Add Extra Cheese'],
          spiceLevel: 'Spicy',
          quantity: 1
        },
        {
          menuItemId: royalFalooda.id,
          sweetnessLevel: 'Less Sugar',
          quantity: 1
        }
      ]
    }
  });
  assert.equal(orderRes.status, 201);
  const order = orderRes.data.order;
  assert.equal(order.subtotal, 330);
  assert.equal(order.discountAmount, 33);
  assert.equal(order.taxAmount, 0);
  assert.equal(order.deliveryFee, 30);
  assert.equal(order.total, 327);

  const patchStatus = await adminApp.reqJson(`/api/admin/orders/${order.id}/status`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { status: 'preparing' }
  });
  assert.equal(patchStatus.status, 200);
  assert.equal(patchStatus.data.order.status, 'preparing');

  // Verify domain_events persisted for cross-process SSE and serverless polling delivery
  const eventsRow = await sharedDb.get('SELECT COUNT(*) AS cnt FROM domain_events');
  assert.ok(Number(eventsRow.cnt) >= 2);

  const adminPoll = await adminApp.reqJson('/api/events?channel=admin&mode=poll&since=0', { cookie: adminCookie });
  assert.equal(adminPoll.status, 200);
  assert.ok(adminPoll.data.events.some((ev) => ev.event === 'order_created'));

  const custPoll = await customerApp.reqJson('/api/events?channel=customer&mode=poll&since=0', { cookie: custCookie });
  assert.equal(custPoll.status, 200);
  assert.ok(custPoll.data.events.some((ev) => ev.event === 'order_updated'));

  // Admin sets custom imageUrl and Customer App immediately serves it
  const patchImg = await adminApp.reqJson(`/api/admin/menu/${royalFalooda.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { imageUrl: 'https://example.com/royal-falooda.jpg' }
  });
  assert.equal(patchImg.status, 200);
  assert.equal(patchImg.data.item.imageUrl, 'https://example.com/royal-falooda.jpg');

  const updatedMenu = await customerApp.reqJson('/api/menu');
  const updatedFalooda = updatedMenu.data.items.find((i) => i.id === royalFalooda.id);
  assert.equal(updatedFalooda.imageUrl, 'https://example.com/royal-falooda.jpg');

  // Admin can alter order items, fulfillment mode & notes
  const alterRes = await adminApp.reqJson(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      fulfillmentType: 'dine-in',
      tableNumber: 'T7',
      notes: 'Extra crispy',
      estimatedMinutes: 18,
      items: [
        {
          menuItemId: bbqPizza.id,
          variantName: 'Large',
          addons: ['Add Extra Cheese'],
          spiceLevel: 'Spicy',
          quantity: 2
        }
      ]
    }
  });
  assert.equal(alterRes.status, 200);
  assert.equal(alterRes.data.order.fulfillmentType, 'dine-in');
  assert.equal(alterRes.data.order.tableNumber, 'T7');
  assert.equal(alterRes.data.order.items.length, 1);
  assert.equal(alterRes.data.order.items[0].quantity, 2);

  // Admin can delete an order and clear order history
  const delSingle = await adminApp.reqJson(`/api/admin/orders/${order.id}`, {
    method: 'DELETE',
    cookie: adminCookie
  });
  assert.equal(delSingle.status, 200);

  const myAfterDel = await customerApp.reqJson('/api/orders/my', { cookie: custCookie });
  assert.equal(myAfterDel.data.orders.length, 0);

  const delAll = await adminApp.reqJson('/api/admin/orders?scope=all', {
    method: 'DELETE',
    cookie: adminCookie
  });
  assert.equal(delAll.status, 200);

  // App version endpoint & admin publishing an update broadcast
  const verBefore = await customerApp.reqJson('/api/version');
  assert.equal(verBefore.status, 200);
  assert.equal(verBefore.data.version, '2.2.0');

  const updRes = await adminApp.reqJson('/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      appVersion: '2.3.0',
      androidVersionCode: '4',
      updateTitle: 'Faster Checkout',
      updateNotes: 'Improved speed and new combos!'
    }
  });
  assert.equal(updRes.status, 200);
  assert.equal(updRes.data.appUpdate.version, '2.3.0');

  const verAfter = await customerApp.reqJson('/api/version');
  assert.equal(verAfter.data.version, '2.3.0');
  assert.equal(verAfter.data.androidVersionCode, 4);

  // Admin can create & delete occasion inquiries
  const iqCreate = await customerApp.reqJson('/api/occasion-inquiries', {
    method: 'POST',
    cookie: custCookie,
    body: {
      contactName: 'Riya Naik',
      contactPhone: '9988776655',
      eventDate: '2026-12-30',
      guestCount: 25,
      occasionType: 'Birthday Party',
      notes: 'Evening snacks'
    }
  });
  assert.equal(iqCreate.status, 201);
  const iqDel = await adminApp.reqJson(`/api/admin/inquiries/${iqCreate.data.inquiry.id}`, {
    method: 'DELETE',
    cookie: adminCookie
  });
  assert.equal(iqDel.status, 200);
});
