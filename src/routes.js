const {
  hashPassword,
  verifyPassword,
  createSession,
  clearSessionCookie,
  getAuthenticatedUser
} = require('./auth');
const { renderItemSvg } = require('./images');
const pkg = require('../package.json');

const APP_DEFAULTS = {
  appVersion: pkg.version || '2.2.0',
  androidVersionCode: '3',
  updateTitle: 'Redesigned Storefront, Category Search & Order Controls',
  updateNotes:
    'Freshly Swiggy-style menu cards & checkout, categorized stock search + add items, customizable kitchen buzzer sounds, and full order alter/delete tools.',
  apkDownloadUrl: '/downloads/freshly-cafe-customer.apk'
};

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0.0.0').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function buildAppUpdateInfo(settings) {
  const storedVer = settings.appVersion || APP_DEFAULTS.appVersion;
  const effectiveVersion =
    compareSemver(APP_DEFAULTS.appVersion, storedVer) > 0 ? APP_DEFAULTS.appVersion : storedVer;
  return {
    version: effectiveVersion,
    androidVersionCode: Math.max(Number(settings.androidVersionCode || 2), Number(APP_DEFAULTS.androidVersionCode)),
    title: settings.updateTitle || APP_DEFAULTS.updateTitle,
    notes: settings.updateNotes || APP_DEFAULTS.updateNotes,
    apkDownloadUrl: settings.apkDownloadUrl || APP_DEFAULTS.apkDownloadUrl
  };
}

const ALLOWED_FULFILLMENT = new Set(['dine-in', 'takeaway', 'drive-through', 'delivery']);
const ALLOWED_PAYMENT = new Set(['upi', 'cash', 'card']);
const ALLOWED_STATUSES = new Set([
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'out-for-delivery',
  'completed',
  'cancelled'
]);

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function getSettingsMap(db) {
  const rows = await db.all('SELECT key, value FROM store_settings');
  const map = { ...APP_DEFAULTS };
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

function parseMenuItem(row, favSet = null) {
  return {
    id: row.id,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    name: row.name,
    description: row.description,
    price: Number(row.price),
    variants: row.variants_json ? JSON.parse(row.variants_json) : null,
    addons: row.addons_json ? JSON.parse(row.addons_json) : null,
    imageUrl: row.image_url ? row.image_url : `/api/item-image/${row.id}.svg`,
    isVeg: Boolean(row.is_veg),
    isPopular: Boolean(row.is_popular),
    isAvailable: Boolean(row.is_available),
    prepMinutes: Number(row.prep_minutes),
    isFavorite: favSet ? favSet.has(row.id) : false
  };
}

async function hydrateOrder(db, orderRow) {
  const rawItems = await db.all(
    `SELECT id, menu_item_id, item_name, variant_name, addons_json, spice_level,
            sweetness_level, special_instructions, unit_price, quantity, line_total
     FROM order_items
     WHERE order_id = ?
     ORDER BY id ASC`,
    orderRow.id
  );
  const items = rawItems.map((it) => ({
    id: it.id,
    menuItemId: it.menu_item_id,
    itemName: it.item_name,
    variantName: it.variant_name,
    addons: JSON.parse(it.addons_json || '[]'),
    spiceLevel: it.spice_level,
    sweetnessLevel: it.sweetness_level,
    specialInstructions: it.special_instructions,
    unitPrice: Number(it.unit_price),
    quantity: Number(it.quantity),
    lineTotal: Number(it.line_total)
  }));

  return {
    id: orderRow.id,
    orderNumber: orderRow.order_number,
    customerId: orderRow.customer_id,
    customerName: orderRow.customer_name,
    customerPhone: orderRow.customer_phone,
    fulfillmentType: orderRow.fulfillment_type,
    noContactDelivery: Boolean(orderRow.no_contact_delivery),
    tableNumber: orderRow.table_number,
    vehicleInfo: orderRow.vehicle_info,
    deliveryAddress: orderRow.delivery_address,
    scheduleSlot: orderRow.schedule_slot,
    paymentMethod: orderRow.payment_method,
    paymentStatus: orderRow.payment_status,
    promoCode: orderRow.promo_code,
    subtotal: Number(orderRow.subtotal),
    discountAmount: Number(orderRow.discount_amount),
    taxAmount: Number(orderRow.tax_amount),
    deliveryFee: Number(orderRow.delivery_fee),
    total: Number(orderRow.total),
    notes: orderRow.notes,
    status: orderRow.status,
    cancelReason: orderRow.cancel_reason,
    estimatedMinutes: Number(orderRow.estimated_minutes),
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at,
    items
  };
}

function isWithinDeliveryHours(date = new Date()) {
  const mins = date.getHours() * 60 + date.getMinutes();
  return mins >= 17 * 60 && mins <= 22 * 60 + 30;
}

function roundMoney(n) {
  return Math.round(n * 100) / 100;
}

async function computeOrderPricing(db, { items, fulfillmentType, promoCode }, settings, opts = {}) {
  const { allowSoldOut = false, toleratePromoDrop = false } = opts;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Cart is empty');
  }
  if (!ALLOWED_FULFILLMENT.has(fulfillmentType)) {
    throw new Error('Invalid fulfillment type');
  }

  const resolvedItems = [];
  let subtotal = 0;
  let maxItemPrep = Number(settings.basePrepMinutes || 15);

  for (const raw of items) {
    const qty = Number(raw.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new Error('Invalid item quantity');
    }

    const dbItem = await db.get('SELECT * FROM menu_items WHERE id = ?', Number(raw.menuItemId));
    if (!dbItem) {
      throw new Error('Menu item not found');
    }
    if (!dbItem.is_available && !allowSoldOut) {
      throw new Error(`${dbItem.name} is currently sold out`);
    }

    let basePrice = Number(dbItem.price);
    let chosenVariant = '';
    const variants = dbItem.variants_json ? JSON.parse(dbItem.variants_json) : null;
    if (variants && variants.length > 0) {
      const requested = String(raw.variantName || variants[0].name);
      const matched = variants.find((v) => v.name === requested);
      if (!matched) {
        throw new Error(`Invalid variant "${requested}" for ${dbItem.name}`);
      }
      basePrice = Number(matched.price);
      chosenVariant = matched.name;
    }

    const allowedAddons = dbItem.addons_json ? JSON.parse(dbItem.addons_json) : [];
    const selectedAddons = [];
    let addonsTotal = 0;
    if (Array.isArray(raw.addons)) {
      for (const addonName of raw.addons) {
        const match = allowedAddons.find((a) => a.name === addonName);
        if (match) {
          selectedAddons.push({ name: match.name, price: Number(match.price) });
          addonsTotal += Number(match.price);
        }
      }
    }

    const unitPrice = roundMoney(basePrice + addonsTotal);
    const lineTotal = roundMoney(unitPrice * qty);
    subtotal = roundMoney(subtotal + lineTotal);
    maxItemPrep = Math.max(maxItemPrep, Number(dbItem.prep_minutes || 12));

    resolvedItems.push({
      menuItemId: dbItem.id,
      itemName: dbItem.name,
      variantName: chosenVariant,
      addons: selectedAddons,
      spiceLevel: String(raw.spiceLevel || '').slice(0, 30),
      sweetnessLevel: String(raw.sweetnessLevel || '').slice(0, 30),
      specialInstructions: String(raw.specialInstructions || '').slice(0, 160),
      unitPrice,
      quantity: qty,
      lineTotal
    });
  }

  let discountAmount = 0;
  let appliedPromo = '';
  const cleanCode = String(promoCode || '').trim().toUpperCase();
  if (cleanCode) {
    const promo = await db.get('SELECT * FROM promo_codes WHERE code = ? AND is_active = 1', cleanCode);
    if (!promo) {
      if (!toleratePromoDrop) throw new Error(`Promo code "${cleanCode}" is invalid or expired`);
    } else if (subtotal < Number(promo.min_order)) {
      if (!toleratePromoDrop) throw new Error(`Promo ${cleanCode} requires a minimum order of ₹${promo.min_order}`);
    } else {
      discountAmount =
        promo.discount_type === 'percent'
          ? roundMoney((subtotal * Number(promo.discount_value)) / 100)
          : Math.min(subtotal, Number(promo.discount_value));
      appliedPromo = promo.code;
    }
  }

  const taxableBase = Math.max(0, roundMoney(subtotal - discountAmount));
  const gstPercent = settings.gstPercent !== undefined ? Number(settings.gstPercent) : 0;
  const taxAmount = roundMoney((taxableBase * gstPercent) / 100);

  let deliveryFee = 0;
  if (fulfillmentType === 'delivery') {
    const freeAbove = settings.freeDeliveryAbove !== undefined ? Number(settings.freeDeliveryAbove) : 500;
    const fee = settings.deliveryFee !== undefined ? Number(settings.deliveryFee) : 30;
    deliveryFee = subtotal >= freeAbove ? 0 : fee;
  }

  const total = roundMoney(taxableBase + taxAmount + deliveryFee);

  const activeRow = await db.get(
    "SELECT COUNT(*) AS cnt FROM orders WHERE status IN ('pending', 'confirmed', 'preparing')"
  );
  const activeQueue = Number(activeRow?.cnt || 0);
  const estimatedMinutes = maxItemPrep + Math.min(20, activeQueue * 3) + (fulfillmentType === 'delivery' ? 12 : 0);

  return {
    resolvedItems,
    promoCode: appliedPromo,
    subtotal,
    discountAmount,
    taxAmount,
    deliveryFee,
    total,
    estimatedMinutes
  };
}

function createApiHandler(db, hub, options = {}) {
  const mode = options.mode || 'all';
  const serverless = Boolean(options.serverless);
  const allowCustomer = mode === 'all' || mode === 'customer';
  const allowAdmin = mode === 'all' || mode === 'admin';

  return async function handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const method = req.method;

    // 0. Item Image SVG Endpoint
    const imgMatch = pathname.match(/^\/api\/item-image\/(\d+)\.svg$/);
    if (method === 'GET' && imgMatch) {
      const itemId = Number(imgMatch[1]);
      const row = await db.get(
        `SELECT m.id, m.name, m.is_veg, c.slug AS category_slug
         FROM menu_items m
         JOIN categories c ON c.id = m.category_id
         WHERE m.id = ?`,
        itemId
      );
      if (!row) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('Not found');
      }
      const svg = renderItemSvg({
        id: row.id,
        name: row.name,
        isVeg: Boolean(row.is_veg),
        categorySlug: row.category_slug
      });
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600'
      });
      return res.end(svg);
    }

    // 1. Bootstrap, Version & Menu
    if (method === 'GET' && pathname === '/api/version') {
      const settings = await getSettingsMap(db);
      return sendJson(res, 200, { ok: true, ...buildAppUpdateInfo(settings) });
    }

    if (allowCustomer && method === 'GET' && pathname === '/api/bootstrap') {
      const settings = await getSettingsMap(db);
      const categories = await db.all('SELECT id, slug, name, icon, sort_order FROM categories ORDER BY sort_order ASC');
      const promos = await db.all(
        'SELECT code, description, discount_type, discount_value, min_order FROM promo_codes WHERE is_active = 1'
      );
      const reviews = await db.all(
        'SELECT id, customer_name, rating, comment, created_at FROM reviews ORDER BY created_at DESC LIMIT 12'
      );
      const customer = await getAuthenticatedUser(db, req, 'customer');

      return sendJson(res, 200, {
        settings,
        appUpdate: buildAppUpdateInfo(settings),
        categories,
        promos,
        reviews,
        deliveryWindowActive: isWithinDeliveryHours(),
        customer
      });
    }

    if (allowAdmin && method === 'GET' && pathname === '/api/admin/bootstrap') {
      const settings = await getSettingsMap(db);
      const categories = await db.all('SELECT id, slug, name, icon, sort_order FROM categories ORDER BY sort_order ASC');
      const admin = await getAuthenticatedUser(db, req, 'admin');
      return sendJson(res, 200, {
        settings,
        appUpdate: buildAppUpdateInfo(settings),
        categories,
        admin
      });
    }

    if (method === 'GET' && pathname === '/api/menu') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      const favSet = new Set();
      if (customer) {
        const favRows = await db.all('SELECT menu_item_id FROM favorites WHERE user_id = ?', customer.id);
        for (const r of favRows) favSet.add(r.menu_item_id);
      }

      const categories = await db.all('SELECT id, slug, name, icon, sort_order FROM categories ORDER BY sort_order ASC');
      const rows = await db.all(
        `SELECT m.*, c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon
         FROM menu_items m
         JOIN categories c ON c.id = m.category_id
         ORDER BY c.sort_order ASC, m.is_popular DESC, m.id ASC`
      );

      return sendJson(res, 200, {
        categories,
        items: rows.map((r) => parseMenuItem(r, favSet))
      });
    }

    // 2. Real-time Server-Sent Events (SSE) + Serverless Polling Feed
    if (method === 'GET' && pathname === '/api/events') {
      const channel = urlObj.searchParams.get('channel');
      const pollMode = urlObj.searchParams.get('mode') === 'poll';
      const sinceParam = urlObj.searchParams.get('since');

      async function handlePollResponse(roleFilter, userId = null) {
        if (sinceParam === null || sinceParam === '') {
          const row = await db.get('SELECT COALESCE(MAX(id), 0) AS maxId FROM domain_events');
          return sendJson(res, 200, { lastEventId: Number(row?.maxId || 0), events: [] });
        }
        const sinceId = Math.max(0, Number(sinceParam) || 0);
        const rows = await db.all(
          `SELECT id, target_role, target_user_id, event_name, payload_json
           FROM domain_events
           WHERE id > ?
           ORDER BY id ASC
           LIMIT 100`,
          sinceId
        );
        let lastEventId = sinceId;
        const events = [];
        for (const r of rows) {
          lastEventId = Number(r.id);
          const matchesAdmin = roleFilter === 'admin' && r.target_role === 'admin';
          const matchesCustomer =
            roleFilter === 'customer' &&
            (r.target_role === 'all-customers' ||
              (r.target_role === 'customer' && Number(r.target_user_id) === Number(userId)));
          if (!matchesAdmin && !matchesCustomer) continue;
          try {
            events.push({ id: lastEventId, event: r.event_name, payload: JSON.parse(r.payload_json) });
          } catch {
            events.push({ id: lastEventId, event: r.event_name, payload: null });
          }
        }
        return sendJson(res, 200, { lastEventId, events });
      }

      if (allowAdmin && channel === 'admin') {
        const admin = await getAuthenticatedUser(db, req, 'admin');
        if (!admin) return sendJson(res, 401, { error: 'Admin authentication required' });
        if (pollMode) return handlePollResponse('admin');
        if (serverless) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache'
          });
          res.end('event: use_polling\ndata: {}\n\n');
          return;
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ role: 'admin' })}\n\n`);
        const remove = hub.addAdmin(res);
        const timer = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(timer);
            remove();
          }
        }, 25000);
        req.on('close', () => {
          clearInterval(timer);
          remove();
        });
        return;
      }

      if (allowCustomer && channel === 'customer') {
        const customer = await getAuthenticatedUser(db, req, 'customer');
        if (!customer) return sendJson(res, 401, { error: 'Customer authentication required' });
        if (pollMode) return handlePollResponse('customer', customer.id);
        if (serverless) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache'
          });
          res.end('event: use_polling\ndata: {}\n\n');
          return;
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ role: 'customer', userId: customer.id })}\n\n`);
        const remove = hub.addCustomer(customer.id, res);
        const timer = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(timer);
            remove();
          }
        }, 25000);
        req.on('close', () => {
          clearInterval(timer);
          remove();
        });
        return;
      }

      return sendJson(res, 400, { error: 'Invalid SSE channel' });
    }

    // 3. Separate Customer & Admin Authentication
    if (allowCustomer && method === 'POST' && pathname === '/api/auth/customer/register') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const password = String(body.password || '');
      const address = String(body.defaultAddress || '').trim();

      if (name.length < 2) return sendJson(res, 400, { error: 'Please enter your full name' });
      if (!email.includes('@')) return sendJson(res, 400, { error: 'Please enter a valid email address' });
      if (phone.length < 8) return sendJson(res, 400, { error: 'Please enter a valid phone number' });
      if (password.length < 6) return sendJson(res, 400, { error: 'Password must be at least 6 characters' });

      const existing = await db.get('SELECT id FROM users WHERE email = ?', email);
      if (existing) return sendJson(res, 409, { error: 'An account with this email already exists' });

      const now = new Date().toISOString();
      const resInsert = await db.run(
        `INSERT INTO users (name, email, phone, password_hash, role, default_address, created_at)
         VALUES (?, ?, ?, ?, 'customer', ?, ?)`,
        name,
        email,
        phone,
        hashPassword(password),
        address,
        now
      );

      const user = {
        id: Number(resInsert.lastInsertRowid),
        name,
        email,
        phone,
        role: 'customer',
        defaultAddress: address
      };
      const session = await createSession(db, user);
      return sendJson(res, 201, { user, token: session.token }, { 'Set-Cookie': session.cookieHeader });
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/auth/customer/login') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      const row = await db.get('SELECT * FROM users WHERE email = ?', email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }
      if (row.role !== 'customer') {
        return sendJson(res, 403, {
          error: 'This is an Admin account. Please sign in through the Admin Portal.'
        });
      }

      const user = {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        role: row.role,
        defaultAddress: row.default_address || ''
      };
      const session = await createSession(db, user);
      return sendJson(res, 200, { user, token: session.token }, { 'Set-Cookie': session.cookieHeader });
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/auth/customer/logout') {
      const cookie = await clearSessionCookie(db, req, 'customer');
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
    }

    if (allowAdmin && method === 'POST' && pathname === '/api/auth/admin/login') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      const row = await db.get('SELECT * FROM users WHERE email = ?', email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid admin credentials' });
      }
      if (row.role !== 'admin') {
        return sendJson(res, 403, {
          error: 'Customer accounts cannot access the Admin Portal.'
        });
      }

      const user = {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        role: row.role
      };
      const session = await createSession(db, user);
      return sendJson(res, 200, { user, token: session.token }, { 'Set-Cookie': session.cookieHeader });
    }

    if (allowAdmin && method === 'POST' && pathname === '/api/auth/admin/logout') {
      const cookie = await clearSessionCookie(db, req, 'admin');
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
    }

    // 4. Customer Ordering & Interactions
    if (allowCustomer && method === 'POST' && pathname === '/api/orders/quote') {
      const body = await readJsonBody(req);
      const settings = await getSettingsMap(db);
      try {
        const quote = await computeOrderPricing(db, body, settings);
        return sendJson(res, 200, quote);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/orders') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      if (!customer) {
        return sendJson(res, 401, { error: 'Please sign in as a customer to place an order' });
      }

      const settings = await getSettingsMap(db);
      if (settings.acceptingOrders !== 'true') {
        return sendJson(res, 400, { error: 'Freshly Cafe is temporarily paused for new online orders.' });
      }

      const body = await readJsonBody(req);
      const fulfillmentType = String(body.fulfillmentType || 'takeaway');
      const paymentMethod = String(body.paymentMethod || 'upi');
      const scheduleSlot = String(body.scheduleSlot || 'ASAP');

      if (!ALLOWED_PAYMENT.has(paymentMethod)) {
        return sendJson(res, 400, { error: 'Invalid payment method' });
      }
      if (fulfillmentType === 'delivery' && settings.deliveryEnabled !== 'true') {
        return sendJson(res, 400, { error: 'Delivery is currently paused. Please choose Takeaway or Dine-In.' });
      }
      if (
        fulfillmentType === 'delivery' &&
        settings.enforceDeliveryWindow === 'true' &&
        scheduleSlot === 'ASAP' &&
        !isWithinDeliveryHours()
      ) {
        return sendJson(res, 400, {
          error: 'ASAP delivery is available 5:00 PM – 10:30 PM. Please schedule a delivery slot or choose Takeaway.'
        });
      }

      const customerName = String(body.customerName || customer.name).trim();
      const customerPhone = String(body.customerPhone || customer.phone).trim();
      const tableNumber = String(body.tableNumber || '').trim();
      const vehicleInfo = String(body.vehicleInfo || '').trim();
      const deliveryAddress = String(body.deliveryAddress || customer.defaultAddress || '').trim();
      const noContactDelivery = Boolean(body.noContactDelivery);
      const notes = String(body.notes || '').trim().slice(0, 300);

      if (!customerName || customerPhone.length < 8) {
        return sendJson(res, 400, { error: 'Valid contact name and phone number are required' });
      }
      if (fulfillmentType === 'dine-in' && !tableNumber) {
        return sendJson(res, 400, { error: 'Please enter your Table Number for Dine-In' });
      }
      if (fulfillmentType === 'delivery' && deliveryAddress.length < 6) {
        return sendJson(res, 400, { error: 'Please enter a complete delivery address' });
      }

      let pricing;
      try {
        pricing = await computeOrderPricing(
          db,
          {
            items: body.items,
            fulfillmentType,
            promoCode: body.promoCode
          },
          settings
        );
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }

      const now = new Date().toISOString();
      const maxRow = await db.get('SELECT COALESCE(MAX(id), 0) AS maxId FROM orders');
      const orderNumber = `FC-${1001 + Number(maxRow?.maxId || 0)}`;
      const paymentStatus = paymentMethod === 'cash' ? 'pending' : 'paid';

      const orderId = await db.transaction(async (tx) => {
        const orderRes = await tx.run(
          `INSERT INTO orders (
            order_number, customer_id, customer_name, customer_phone, fulfillment_type,
            no_contact_delivery, table_number, vehicle_info, delivery_address, schedule_slot,
            payment_method, payment_status, promo_code, subtotal, discount_amount, tax_amount,
            delivery_fee, total, notes, status, estimated_minutes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
          orderNumber,
          customer.id,
          customerName,
          customerPhone,
          fulfillmentType,
          noContactDelivery ? 1 : 0,
          tableNumber,
          vehicleInfo,
          deliveryAddress,
          scheduleSlot,
          paymentMethod,
          paymentStatus,
          pricing.promoCode,
          pricing.subtotal,
          pricing.discountAmount,
          pricing.taxAmount,
          pricing.deliveryFee,
          pricing.total,
          notes,
          pricing.estimatedMinutes,
          now,
          now
        );
        const insertedId = Number(orderRes.lastInsertRowid);

        for (const it of pricing.resolvedItems) {
          await tx.run(
            `INSERT INTO order_items (
              order_id, menu_item_id, item_name, variant_name, addons_json,
              spice_level, sweetness_level, special_instructions, unit_price, quantity, line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            insertedId,
            it.menuItemId,
            it.itemName,
            it.variantName,
            JSON.stringify(it.addons),
            it.spiceLevel,
            it.sweetnessLevel,
            it.specialInstructions,
            it.unitPrice,
            it.quantity,
            it.lineTotal
          );
        }

        if (deliveryAddress && fulfillmentType === 'delivery') {
          await tx.run('UPDATE users SET default_address = ? WHERE id = ?', deliveryAddress, customer.id);
        }
        return insertedId;
      });

      const orderRow = await db.get('SELECT * FROM orders WHERE id = ?', orderId);
      const order = await hydrateOrder(db, orderRow);
      hub.emitToAdmins('order_created', order);
      hub.emitToCustomer(customer.id, 'order_updated', order);
      return sendJson(res, 201, { order });
    }

    if (allowCustomer && method === 'GET' && pathname === '/api/orders/my') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      if (!customer) return sendJson(res, 401, { error: 'Customer authentication required' });

      const rows = await db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 40', customer.id);
      const orders = await Promise.all(rows.map((r) => hydrateOrder(db, r)));
      return sendJson(res, 200, { orders });
    }

    const cancelMatch = pathname.match(/^\/api\/orders\/(\d+)\/cancel$/);
    if (allowCustomer && method === 'POST' && cancelMatch) {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      if (!customer) return sendJson(res, 401, { error: 'Customer authentication required' });

      const orderId = Number(cancelMatch[1]);
      const row = await db.get('SELECT * FROM orders WHERE id = ? AND customer_id = ?', orderId, customer.id);
      if (!row) return sendJson(res, 404, { error: 'Order not found' });
      if (!['pending', 'confirmed'].includes(row.status)) {
        return sendJson(res, 400, { error: 'Order is already being prepared and cannot be cancelled online' });
      }

      const now = new Date().toISOString();
      await db.run(
        "UPDATE orders SET status = 'cancelled', cancel_reason = 'Cancelled by customer', updated_at = ? WHERE id = ?",
        now,
        orderId
      );
      const updated = await hydrateOrder(db, await db.get('SELECT * FROM orders WHERE id = ?', orderId));
      hub.emitToAdmins('order_updated', updated);
      hub.emitToCustomer(customer.id, 'order_updated', updated);
      return sendJson(res, 200, { order: updated });
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/favorites/toggle') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      if (!customer) return sendJson(res, 401, { error: 'Customer authentication required' });

      const body = await readJsonBody(req);
      const menuItemId = Number(body.menuItemId);
      const exists = await db.get(
        'SELECT 1 AS found FROM favorites WHERE user_id = ? AND menu_item_id = ?',
        customer.id,
        menuItemId
      );

      if (exists) {
        await db.run('DELETE FROM favorites WHERE user_id = ? AND menu_item_id = ?', customer.id, menuItemId);
        return sendJson(res, 200, { isFavorite: false });
      }
      await db.run('INSERT INTO favorites (user_id, menu_item_id) VALUES (?, ?)', customer.id, menuItemId);
      return sendJson(res, 200, { isFavorite: true });
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/reviews') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      if (!customer) return sendJson(res, 401, { error: 'Please sign in as a customer to submit a review' });

      const body = await readJsonBody(req);
      const rating = Number(body.rating);
      const comment = String(body.comment || '').trim();
      const orderId = body.orderId ? Number(body.orderId) : null;
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return sendJson(res, 400, { error: 'Rating must be between 1 and 5' });
      }
      if (comment.length < 3) {
        return sendJson(res, 400, { error: 'Please write a short review comment' });
      }

      const now = new Date().toISOString();
      const resInsert = await db.run(
        'INSERT INTO reviews (user_id, order_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        customer.id,
        orderId,
        customer.name,
        rating,
        comment.slice(0, 300),
        now
      );

      const review = await db.get(
        'SELECT id, customer_name, rating, comment, created_at FROM reviews WHERE id = ?',
        Number(resInsert.lastInsertRowid)
      );
      return sendJson(res, 201, { review });
    }

    if (allowCustomer && method === 'POST' && pathname === '/api/occasion-inquiries') {
      const customer = await getAuthenticatedUser(db, req, 'customer');
      const body = await readJsonBody(req);
      const contactName = String(body.contactName || customer?.name || '').trim();
      const contactPhone = String(body.contactPhone || customer?.phone || '').trim();
      const eventDate = String(body.eventDate || '').trim();
      const guestCount = Number(body.guestCount || 0);
      const occasionType = String(body.occasionType || 'Birthday / Party').trim();
      const notes = String(body.notes || '').trim();

      if (!contactName || contactPhone.length < 8 || !eventDate || guestCount < 5) {
        return sendJson(res, 400, {
          error: 'Please enter contact name, valid phone, event date, and guest count (min 5).'
        });
      }

      const now = new Date().toISOString();
      const resInsert = await db.run(
        `INSERT INTO occasion_inquiries (user_id, contact_name, contact_phone, event_date, guest_count, occasion_type, notes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
        customer ? customer.id : null,
        contactName,
        contactPhone,
        eventDate,
        guestCount,
        occasionType,
        notes,
        now
      );

      const inquiry = await db.get(
        'SELECT * FROM occasion_inquiries WHERE id = ?',
        Number(resInsert.lastInsertRowid)
      );
      hub.emitToAdmins('inquiry_created', inquiry);
      return sendJson(res, 201, { inquiry });
    }

    // 5. Admin Protected Routes
    if (allowAdmin && pathname.startsWith('/api/admin/')) {
      const admin = await getAuthenticatedUser(db, req, 'admin');
      if (!admin) {
        return sendJson(res, 401, { error: 'Admin authentication required' });
      }

      if (method === 'GET' && pathname === '/api/admin/orders') {
        const statusFilter = urlObj.searchParams.get('status');
        const rows =
          statusFilter && ALLOWED_STATUSES.has(statusFilter)
            ? await db.all('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 100', statusFilter)
            : await db.all('SELECT * FROM orders ORDER BY id DESC LIMIT 100');
        const orders = await Promise.all(rows.map((r) => hydrateOrder(db, r)));
        return sendJson(res, 200, { orders });
      }

      const statusMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
      if (method === 'PATCH' && statusMatch) {
        const orderId = Number(statusMatch[1]);
        const body = await readJsonBody(req);
        const nextStatus = String(body.status || '');
        const cancelReason = String(body.cancelReason || '').trim();
        if (!ALLOWED_STATUSES.has(nextStatus)) {
          return sendJson(res, 400, { error: 'Invalid order status' });
        }

        const existing = await db.get('SELECT * FROM orders WHERE id = ?', orderId);
        if (!existing) return sendJson(res, 404, { error: 'Order not found' });

        const now = new Date().toISOString();
        const paymentStatus = nextStatus === 'completed' ? 'paid' : existing.payment_status;
        await db.run(
          `UPDATE orders
           SET status = ?, cancel_reason = ?, payment_status = ?, updated_at = ?
           WHERE id = ?`,
          nextStatus,
          nextStatus === 'cancelled' ? cancelReason || 'Cancelled by cafe staff' : existing.cancel_reason,
          paymentStatus,
          now,
          orderId
        );

        const updated = await hydrateOrder(db, await db.get('SELECT * FROM orders WHERE id = ?', orderId));
        hub.emitToAdmins('order_updated', updated);
        hub.emitToCustomer(updated.customerId, 'order_updated', updated);
        return sendJson(res, 200, { order: updated });
      }

      const alterOrderMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
      if (method === 'PATCH' && alterOrderMatch) {
        const orderId = Number(alterOrderMatch[1]);
        const existing = await db.get('SELECT * FROM orders WHERE id = ?', orderId);
        if (!existing) return sendJson(res, 404, { error: 'Order not found' });

        const body = await readJsonBody(req);
        const fulfillmentType =
          body.fulfillmentType !== undefined ? String(body.fulfillmentType) : existing.fulfillment_type;
        if (!ALLOWED_FULFILLMENT.has(fulfillmentType)) {
          return sendJson(res, 400, { error: 'Invalid fulfillment type' });
        }

        const status = body.status !== undefined ? String(body.status) : existing.status;
        if (!ALLOWED_STATUSES.has(status)) {
          return sendJson(res, 400, { error: 'Invalid order status' });
        }

        const paymentMethod =
          body.paymentMethod !== undefined ? String(body.paymentMethod) : existing.payment_method;
        if (!ALLOWED_PAYMENT.has(paymentMethod)) {
          return sendJson(res, 400, { error: 'Invalid payment method' });
        }

        const paymentStatus =
          body.paymentStatus !== undefined
            ? String(body.paymentStatus)
            : status === 'completed'
              ? 'paid'
              : existing.payment_status;
        const customerName =
          body.customerName !== undefined ? String(body.customerName).trim() : existing.customer_name;
        const customerPhone =
          body.customerPhone !== undefined ? String(body.customerPhone).trim() : existing.customer_phone;
        const tableNumber =
          body.tableNumber !== undefined ? String(body.tableNumber).trim() : existing.table_number;
        const vehicleInfo =
          body.vehicleInfo !== undefined ? String(body.vehicleInfo).trim() : existing.vehicle_info;
        const deliveryAddress =
          body.deliveryAddress !== undefined ? String(body.deliveryAddress).trim() : existing.delivery_address;
        const notes = body.notes !== undefined ? String(body.notes).trim() : existing.notes;
        const estimatedMinutes =
          body.estimatedMinutes !== undefined
            ? Math.max(1, Math.min(180, Number(body.estimatedMinutes) || existing.estimated_minutes))
            : existing.estimated_minutes;

        const now = new Date().toISOString();
        let nextTotals = null;

        if (body.items !== undefined) {
          if (!Array.isArray(body.items) || body.items.length === 0) {
            return sendJson(res, 400, {
              error: 'Order must keep at least 1 item (use Delete or Cancel to remove an order).'
            });
          }
          const settings = await getSettingsMap(db);
          const promoCode = body.promoCode !== undefined ? String(body.promoCode) : existing.promo_code;
          try {
            nextTotals = await computeOrderPricing(
              db,
              { items: body.items, fulfillmentType, promoCode },
              settings,
              { allowSoldOut: true, toleratePromoDrop: true }
            );
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        } else if (fulfillmentType !== existing.fulfillment_type) {
          const currentItems = await db.all('SELECT * FROM order_items WHERE order_id = ?', orderId);
          const settings = await getSettingsMap(db);
          const mappedItems = currentItems.map((it) => ({
            menuItemId: it.menu_item_id,
            quantity: Number(it.quantity),
            variantName: it.variant_name,
            addons: JSON.parse(it.addons_json || '[]').map((a) => a.name),
            spiceLevel: it.spice_level,
            sweetnessLevel: it.sweetness_level,
            specialInstructions: it.special_instructions
          }));
          try {
            nextTotals = await computeOrderPricing(
              db,
              { items: mappedItems, fulfillmentType, promoCode: existing.promo_code },
              settings,
              { allowSoldOut: true, toleratePromoDrop: true }
            );
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        }

        await db.transaction(async (tx) => {
          if (nextTotals) {
            await tx.run(
              `UPDATE orders
               SET status = ?, fulfillment_type = ?, customer_name = ?, customer_phone = ?,
                   table_number = ?, vehicle_info = ?, delivery_address = ?, notes = ?,
                   payment_method = ?, payment_status = ?, estimated_minutes = ?,
                   promo_code = ?, subtotal = ?, discount_amount = ?, tax_amount = ?,
                   delivery_fee = ?, total = ?, updated_at = ?
               WHERE id = ?`,
              status,
              fulfillmentType,
              customerName || existing.customer_name,
              customerPhone || existing.customer_phone,
              tableNumber,
              vehicleInfo,
              deliveryAddress,
              notes,
              paymentMethod,
              paymentStatus,
              estimatedMinutes,
              nextTotals.promoCode,
              nextTotals.subtotal,
              nextTotals.discountAmount,
              nextTotals.taxAmount,
              nextTotals.deliveryFee,
              nextTotals.total,
              now,
              orderId
            );

            await tx.run('DELETE FROM order_items WHERE order_id = ?', orderId);
            for (const it of nextTotals.resolvedItems) {
              await tx.run(
                `INSERT INTO order_items (
                  order_id, menu_item_id, item_name, variant_name, addons_json,
                  spice_level, sweetness_level, special_instructions, unit_price, quantity, line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                orderId,
                it.menuItemId,
                it.itemName,
                it.variantName,
                JSON.stringify(it.addons),
                it.spiceLevel,
                it.sweetnessLevel,
                it.specialInstructions,
                it.unitPrice,
                it.quantity,
                it.lineTotal
              );
            }
          } else {
            await tx.run(
              `UPDATE orders
               SET status = ?, fulfillment_type = ?, customer_name = ?, customer_phone = ?,
                   table_number = ?, vehicle_info = ?, delivery_address = ?, notes = ?,
                   payment_method = ?, payment_status = ?, estimated_minutes = ?, updated_at = ?
               WHERE id = ?`,
              status,
              fulfillmentType,
              customerName || existing.customer_name,
              customerPhone || existing.customer_phone,
              tableNumber,
              vehicleInfo,
              deliveryAddress,
              notes,
              paymentMethod,
              paymentStatus,
              estimatedMinutes,
              now,
              orderId
            );
          }
        });

        const updated = await hydrateOrder(db, await db.get('SELECT * FROM orders WHERE id = ?', orderId));
        hub.emitToAdmins('order_updated', updated);
        hub.emitToCustomer(updated.customerId, 'order_updated', updated);
        return sendJson(res, 200, { order: updated });
      }

      const deleteOrderMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
      if (method === 'DELETE' && deleteOrderMatch) {
        const orderId = Number(deleteOrderMatch[1]);
        const existing = await db.get('SELECT id, order_number, customer_id FROM orders WHERE id = ?', orderId);
        if (!existing) return sendJson(res, 404, { error: 'Order not found' });

        await db.run('DELETE FROM orders WHERE id = ?', orderId);
        hub.emitToAdmins('order_deleted', { id: orderId, orderNumber: existing.order_number });
        hub.emitToCustomer(existing.customer_id, 'order_deleted', {
          id: orderId,
          orderNumber: existing.order_number
        });
        return sendJson(res, 200, { ok: true, id: orderId });
      }

      if (method === 'DELETE' && pathname === '/api/admin/orders') {
        const scope = urlObj.searchParams.get('scope') || 'all';
        if (scope === 'history') {
          const info = await db.run("DELETE FROM orders WHERE status IN ('completed', 'cancelled')");
          hub.emitToAdmins('orders_cleared', { scope });
          hub.emitToAllCustomers('orders_cleared', { scope });
          return sendJson(res, 200, { ok: true, deleted: Number(info.changes || 0) });
        }
        const info = await db.run('DELETE FROM orders');
        try {
          await db.run("DELETE FROM sqlite_sequence WHERE name IN ('orders', 'order_items')");
        } catch {
          // Ignore if sqlite_sequence does not exist
        }
        hub.emitToAdmins('orders_cleared', { scope: 'all' });
        hub.emitToAllCustomers('orders_cleared', { scope: 'all' });
        return sendJson(res, 200, { ok: true, deleted: Number(info.changes || 0) });
      }

      if (method === 'GET' && pathname === '/api/admin/analytics') {
        const summary = await db.get(
          `SELECT
            COUNT(*) AS totalOrders,
            COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END), 0) AS totalRevenue,
            COALESCE(AVG(CASE WHEN status != 'cancelled' THEN total END), 0) AS avgOrderValue,
            SUM(CASE WHEN status IN ('pending', 'confirmed', 'preparing', 'ready', 'out-for-delivery') THEN 1 ELSE 0 END) AS activeOrders,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedOrders,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelledOrders
           FROM orders`
        );

        const fulfillmentMix = await db.all(
          `SELECT fulfillment_type AS type, COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue
           FROM orders
           WHERE status != 'cancelled'
           GROUP BY fulfillment_type`
        );

        const topItems = await db.all(
          `SELECT oi.item_name AS name, SUM(oi.quantity) AS unitsSold, SUM(oi.line_total) AS revenue
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           WHERE o.status != 'cancelled'
           GROUP BY oi.item_name
           ORDER BY unitsSold DESC, revenue DESC
           LIMIT 8`
        );

        const itemStats = await db.get(
          `SELECT COUNT(*) AS totalItems,
                  SUM(CASE WHEN is_available = 1 THEN 1 ELSE 0 END) AS availableItems,
                  SUM(CASE WHEN is_available = 0 THEN 1 ELSE 0 END) AS soldOutItems
           FROM menu_items`
        );

        return sendJson(res, 200, {
          summary: {
            totalOrders: Number(summary?.totalOrders || 0),
            totalRevenue: roundMoney(Number(summary?.totalRevenue || 0)),
            avgOrderValue: roundMoney(Number(summary?.avgOrderValue || 0)),
            activeOrders: Number(summary?.activeOrders || 0),
            completedOrders: Number(summary?.completedOrders || 0),
            cancelledOrders: Number(summary?.cancelledOrders || 0)
          },
          fulfillmentMix,
          topItems,
          itemStats
        });
      }

      if (method === 'POST' && pathname === '/api/admin/menu') {
        const body = await readJsonBody(req);
        const categoryId = Number(body.categoryId);
        const name = String(body.name || '').trim();
        const price = Number(body.price);
        const description = String(body.description || '').trim();
        const imageUrl = String(body.imageUrl || '').trim();
        const isVeg = body.isVeg !== false;
        const isPopular = Boolean(body.isPopular);
        const prepMinutes = Number(body.prepMinutes || 12);
        const variants = Array.isArray(body.variants) && body.variants.length > 0 ? body.variants : null;
        const addons = Array.isArray(body.addons) && body.addons.length > 0 ? body.addons : null;

        if (!name || !Number.isFinite(price) || price <= 0) {
          return sendJson(res, 400, { error: 'Valid item name and positive price are required' });
        }
        const cat = await db.get('SELECT id FROM categories WHERE id = ?', categoryId);
        if (!cat) return sendJson(res, 400, { error: 'Invalid category' });

        const now = new Date().toISOString();
        const resInsert = await db.run(
          `INSERT INTO menu_items
           (category_id, name, description, price, variants_json, addons_json, image_url, is_veg, is_popular, is_available, prep_minutes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          categoryId,
          name,
          description,
          price,
          variants ? JSON.stringify(variants) : null,
          addons ? JSON.stringify(addons) : null,
          imageUrl,
          isVeg ? 1 : 0,
          isPopular ? 1 : 0,
          prepMinutes,
          now
        );

        const row = await db.get(
          `SELECT m.*, c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon
           FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
          Number(resInsert.lastInsertRowid)
        );
        const item = parseMenuItem(row);
        hub.emitToAllCustomers('menu_updated', { itemId: item.id });
        return sendJson(res, 201, { item });
      }

      const menuMatch = pathname.match(/^\/api\/admin\/menu\/(\d+)$/);
      if (method === 'PATCH' && menuMatch) {
        const itemId = Number(menuMatch[1]);
        const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', itemId);
        if (!existing) return sendJson(res, 404, { error: 'Menu item not found' });

        const body = await readJsonBody(req);
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        const description = body.description !== undefined ? String(body.description).trim() : existing.description;
        const imageUrl = body.imageUrl !== undefined ? String(body.imageUrl).trim() : existing.image_url;
        const price = body.price !== undefined ? Number(body.price) : Number(existing.price);
        const isAvailable = body.isAvailable !== undefined ? (body.isAvailable ? 1 : 0) : existing.is_available;
        const isPopular = body.isPopular !== undefined ? (body.isPopular ? 1 : 0) : existing.is_popular;
        const isVeg = body.isVeg !== undefined ? (body.isVeg ? 1 : 0) : existing.is_veg;
        const categoryId = body.categoryId !== undefined ? Number(body.categoryId) : existing.category_id;
        const prepMinutes = body.prepMinutes !== undefined ? Number(body.prepMinutes) : existing.prep_minutes;

        if (!name || !Number.isFinite(price) || price <= 0) {
          return sendJson(res, 400, { error: 'Invalid item name or price' });
        }

        await db.run(
          `UPDATE menu_items
           SET category_id = ?, name = ?, description = ?, image_url = ?, price = ?, is_available = ?, is_popular = ?, is_veg = ?, prep_minutes = ?
           WHERE id = ?`,
          categoryId,
          name,
          description,
          imageUrl,
          price,
          isAvailable,
          isPopular,
          isVeg,
          prepMinutes,
          itemId
        );

        const row = await db.get(
          `SELECT m.*, c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon
           FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
          itemId
        );
        const item = parseMenuItem(row);
        hub.emitToAllCustomers('menu_updated', { itemId: item.id });
        return sendJson(res, 200, { item });
      }

      if (method === 'DELETE' && menuMatch) {
        const itemId = Number(menuMatch[1]);
        const resDel = await db.run('DELETE FROM menu_items WHERE id = ?', itemId);
        if (resDel.changes === 0) return sendJson(res, 404, { error: 'Menu item not found' });
        hub.emitToAllCustomers('menu_updated', { itemId });
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'PATCH' && pathname === '/api/admin/settings') {
        const body = await readJsonBody(req);
        const allowedKeys = [
          'acceptingOrders',
          'deliveryEnabled',
          'enforceDeliveryWindow',
          'gstPercent',
          'deliveryFee',
          'freeDeliveryAbove',
          'basePrepMinutes',
          'appVersion',
          'androidVersionCode',
          'updateTitle',
          'updateNotes',
          'apkDownloadUrl'
        ];
        let touchedUpdate = false;
        for (const k of allowedKeys) {
          if (body[k] !== undefined) {
            await db.run('INSERT OR REPLACE INTO store_settings (key, value) VALUES (?, ?)', k, String(body[k]));
            if (['appVersion', 'androidVersionCode', 'updateTitle', 'updateNotes', 'apkDownloadUrl'].includes(k)) {
              touchedUpdate = true;
            }
          }
        }
        const settings = await getSettingsMap(db);
        const appUpdate = buildAppUpdateInfo(settings);
        hub.emitToAllCustomers('settings_updated', settings);
        if (touchedUpdate) {
          hub.emitToAllCustomers('app_update_available', appUpdate);
        }
        return sendJson(res, 200, { settings, appUpdate });
      }

      if (method === 'GET' && pathname === '/api/admin/promos') {
        const promos = await db.all('SELECT * FROM promo_codes ORDER BY code ASC');
        return sendJson(res, 200, { promos });
      }

      if (method === 'POST' && pathname === '/api/admin/promos') {
        const body = await readJsonBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        const description = String(body.description || '').trim();
        const discountType = body.discountType === 'percent' ? 'percent' : 'flat';
        const discountValue = Number(body.discountValue);
        const minOrder = Number(body.minOrder || 0);
        if (!code || !description || !Number.isFinite(discountValue) || discountValue <= 0) {
          return sendJson(res, 400, { error: 'Valid code, description, and discount value are required' });
        }
        await db.run(
          `INSERT OR REPLACE INTO promo_codes (code, description, discount_type, discount_value, min_order, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`,
          code,
          description,
          discountType,
          discountValue,
          minOrder
        );
        const promos = await db.all('SELECT * FROM promo_codes ORDER BY code ASC');
        return sendJson(res, 201, { promos });
      }

      const promoMatch = pathname.match(/^\/api\/admin\/promos\/([A-Za-z0-9_-]+)$/);
      if (method === 'PATCH' && promoMatch) {
        const code = promoMatch[1].toUpperCase();
        const body = await readJsonBody(req);
        const existing = await db.get('SELECT * FROM promo_codes WHERE code = ?', code);
        if (!existing) return sendJson(res, 404, { error: 'Promo code not found' });
        const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;
        await db.run('UPDATE promo_codes SET is_active = ? WHERE code = ?', isActive, code);
        const promos = await db.all('SELECT * FROM promo_codes ORDER BY code ASC');
        return sendJson(res, 200, { promos });
      }

      if (method === 'GET' && pathname === '/api/admin/inquiries') {
        const inquiries = await db.all('SELECT * FROM occasion_inquiries ORDER BY id DESC LIMIT 50');
        return sendJson(res, 200, { inquiries });
      }

      const inquiryMatch = pathname.match(/^\/api\/admin\/inquiries\/(\d+)$/);
      if (method === 'PATCH' && inquiryMatch) {
        const id = Number(inquiryMatch[1]);
        const body = await readJsonBody(req);
        const status = String(body.status || 'contacted');
        if (!['new', 'contacted', 'confirmed', 'closed'].includes(status)) {
          return sendJson(res, 400, { error: 'Invalid inquiry status' });
        }
        await db.run('UPDATE occasion_inquiries SET status = ? WHERE id = ?', status, id);
        const inquiry = await db.get('SELECT * FROM occasion_inquiries WHERE id = ?', id);
        return sendJson(res, 200, { inquiry });
      }

      if (method === 'DELETE' && inquiryMatch) {
        const id = Number(inquiryMatch[1]);
        const info = await db.run('DELETE FROM occasion_inquiries WHERE id = ?', id);
        if (info.changes === 0) return sendJson(res, 404, { error: 'Occasion inquiry not found' });
        return sendJson(res, 200, { ok: true, id });
      }

      if (method === 'DELETE' && pathname === '/api/admin/inquiries') {
        const info = await db.run('DELETE FROM occasion_inquiries');
        return sendJson(res, 200, { ok: true, deleted: Number(info.changes || 0) });
      }

      return sendJson(res, 404, { error: 'Admin endpoint not found' });
    }

    return sendJson(res, 404, { error: 'API endpoint not found' });
  };
}

module.exports = {
  createApiHandler,
  computeOrderPricing,
  isWithinDeliveryHours
};
