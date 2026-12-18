import { apiRequest, escapeHtml, formatINR, formatTime } from './api.js';

function nextActionFor(order) {
  switch (order.status) {
    case 'pending':
      return { status: 'confirmed', label: 'Confirm Order' };
    case 'confirmed':
      return { status: 'preparing', label: 'Start Preparing' };
    case 'preparing':
      return order.fulfillmentType === 'delivery'
        ? { status: 'out-for-delivery', label: 'Dispatch Delivery' }
        : { status: 'ready', label: 'Mark Ready' };
    case 'ready':
    case 'out-for-delivery':
      return { status: 'completed', label: 'Mark Completed' };
    default:
      return null;
  }
}

function openKotModal(order, ctx) {
  ctx.setModal(`
    <div class="modal">
      <div class="modal-header no-print">
        <h3>Kitchen Order Ticket (KOT)</h3>
        <button class="icon-close" data-close-modal>✕</button>
      </div>
      <div style="font-family:monospace;border:1px dashed #333;padding:14px;border-radius:8px;">
        <div style="text-align:center;font-weight:700;font-size:16px;">FRESHLY CAFE — KOT</div>
        <div style="text-align:center;font-size:12px;">Main Rd, Kavradi Proper / Kandlur</div>
        <hr />
        <div><strong>Order:</strong> ${escapeHtml(order.orderNumber)}</div>
        <div><strong>Mode:</strong> ${escapeHtml(order.fulfillmentType.toUpperCase())} ${order.tableNumber ? `(${escapeHtml(order.tableNumber)})` : ''}</div>
        ${order.vehicleInfo ? `<div><strong>Vehicle:</strong> ${escapeHtml(order.vehicleInfo)}</div>` : ''}
        ${order.deliveryAddress ? `<div><strong>Addr:</strong> ${escapeHtml(order.deliveryAddress)}</div>` : ''}
        <div><strong>Customer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})</div>
        <div><strong>Slot:</strong> ${escapeHtml(order.scheduleSlot)}</div>
        <hr />
        ${order.items
          .map(
            (it) => `
          <div style="margin-bottom:6px;">
            <div><strong>${it.quantity} × ${escapeHtml(it.itemName)}</strong> ${it.variantName ? `[${escapeHtml(it.variantName)}]` : ''}</div>
            ${
              it.addons?.length || it.spiceLevel || it.sweetnessLevel || it.specialInstructions
                ? `<div style="font-size:12px;padding-left:12px;">
                    ${[
                      ...(it.addons || []).map((a) => `+${a.name}`),
                      it.spiceLevel ? `Spice:${it.spiceLevel}` : '',
                      it.sweetnessLevel || '',
                      it.specialInstructions ? `Note:${it.specialInstructions}` : ''
                    ]
                      .filter(Boolean)
                      .map(escapeHtml)
                      .join(' | ')}
                  </div>`
                : ''
            }
          </div>`
          )
          .join('')}
        ${order.notes ? `<hr /><div><strong>Order Note:</strong> ${escapeHtml(order.notes)}</div>` : ''}
        <hr />
        <div style="display:flex;justify-content:space-between;"><strong>TOTAL (${escapeHtml(order.paymentMethod.toUpperCase())})</strong><strong>${formatINR(order.total)}</strong></div>
      </div>
      <div class="no-print" style="display:flex;gap:10px;margin-top:14px;">
        <button type="button" class="btn btn-dark" onclick="window.print()" style="flex:1;">🖨️ Print Ticket</button>
        <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
      </div>
    </div>
  `);
}

function openMenuEditorModal(existingItem, state, ctx, onSaved) {
  const isNew = !existingItem;
  const item = existingItem || {
    categoryId: state.categories[0]?.id || 1,
    name: '',
    description: '',
    price: 80,
    isVeg: true,
    isPopular: false,
    prepMinutes: 12
  };

  ctx.setModal(`
    <div class="modal">
      <div class="modal-header">
        <h3>${isNew ? 'Add New Cafe Item' : `Edit: ${escapeHtml(item.name)}`}</h3>
        <button class="icon-close" data-close-modal>✕</button>
      </div>
      <form id="admin-menu-form">
        <div class="field">
          <label>Category</label>
          <select name="categoryId">
            ${state.categories
              .map(
                (c) => `<option value="${c.id}" ${c.id === item.categoryId ? 'selected' : ''}>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Item Name</label>
            <input type="text" name="name" required value="${escapeHtml(item.name)}" />
          </div>
          <div class="field">
            <label>Base Price (₹)</label>
            <input type="number" name="price" min="1" step="0.5" required value="${item.price}" />
          </div>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea name="description" rows="2">${escapeHtml(item.description)}</textarea>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Prep Time (mins)</label>
            <input type="number" name="prepMinutes" min="2" max="60" value="${item.prepMinutes}" />
          </div>
          <div class="field" style="display:flex;flex-direction:column;justify-content:flex-end;gap:6px;">
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" name="isVeg" ${item.isVeg ? 'checked' : ''} /> Vegetarian</label>
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" name="isPopular" ${item.isPopular ? 'checked' : ''} /> Mark Bestseller</label>
          </div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;margin-top:8px;">
          ${isNew ? 'Create Menu Item' : 'Save Changes'}
        </button>
      </form>
    </div>
  `);

  document.getElementById('admin-menu-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      categoryId: Number(f.categoryId.value),
      name: f.name.value,
      price: Number(f.price.value),
      description: f.description.value,
      prepMinutes: Number(f.prepMinutes.value),
      isVeg: f.isVeg.checked,
      isPopular: f.isPopular.checked
    };
    try {
      if (isNew) {
        await apiRequest('/api/admin/menu', { method: 'POST', body: JSON.stringify(payload) });
        ctx.toast(`Added ${payload.name} to menu!`);
      } else {
        await apiRequest(`/api/admin/menu/${item.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        ctx.toast(`Updated ${payload.name}!`);
      }
      ctx.setModal(null);
      await onSaved();
    } catch (err) {
      ctx.toast(err.message, true);
    }
  };
}

export async function renderAdminPortal(state, ctx) {
  const root = document.getElementById('app');

  if (!state.admin) {
    root.innerHTML = `
      <div class="login-gate">
        <div style="text-align:center;margin-bottom:14px;">
          <div style="font-size:34px;">🔐</div>
          <h2 style="margin:6px 0 4px;">Freshly Cafe Admin Portal</h2>
          <p style="margin:0;font-size:13px;color:var(--muted);">Separate staff & owner login for Kitchen Orders, Menu Stock & Analytics</p>
        </div>
        <div class="demo-box">
          <strong>Demo Admin:</strong> <code>admin@freshlycafe.in</code> / <code>FreshlyAdmin@2026</code>
          <button type="button" class="btn btn-secondary" style="padding:3px 8px;margin-left:8px;font-size:11px;" id="fill-demo-admin">Fill</button>
        </div>
        <form id="admin-login-form">
          <div class="field">
            <label>Admin Email</label>
            <input type="email" name="email" required placeholder="admin@freshlycafe.in" />
          </div>
          <div class="field">
            <label>Password</label>
            <input type="password" name="password" required placeholder="••••••••" />
          </div>
          <button type="submit" class="btn btn-dark" style="width:100%;padding:11px;">Sign In to Admin Dashboard</button>
        </form>
        <p style="text-align:center;margin:14px 0 0;font-size:12.5px;">
          <a href="#/" style="color:var(--red);font-weight:700;">← Back to Customer Storefront</a>
        </p>
      </div>
    `;

    document.getElementById('fill-demo-admin').onclick = () => {
      const f = document.getElementById('admin-login-form');
      f.email.value = 'admin@freshlycafe.in';
      f.password.value = 'FreshlyAdmin@2026';
    };

    document.getElementById('admin-login-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const { user } = await apiRequest('/api/auth/admin/login', {
          method: 'POST',
          body: JSON.stringify({ email: f.email.value, password: f.password.value })
        });
        state.admin = user;
        ctx.toast(`Signed in as ${user.name}`);
        await ctx.afterAdminAuth();
        renderAdminPortal(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
    return;
  }

  // Load admin data
  try {
    const [ordersRes, analyticsRes, promosRes, inqRes] = await Promise.all([
      apiRequest('/api/admin/orders'),
      apiRequest('/api/admin/analytics'),
      apiRequest('/api/admin/promos'),
      apiRequest('/api/admin/inquiries')
    ]);
    state.adminData.orders = ordersRes.orders;
    state.adminData.analytics = analyticsRes;
    state.adminData.promos = promosRes.promos;
    state.adminData.inquiries = inqRes.inquiries;
  } catch (err) {
    ctx.toast(err.message, true);
  }

  const ad = state.adminData;
  const a = ad.analytics;
  const activeTab = ad.tab || 'orders';

  const renderOrdersTab = () => {
    const filter = ad.orderFilter || 'active';
    const list = ad.orders.filter((o) => {
      if (filter === 'all') return true;
      if (filter === 'active') return !['completed', 'cancelled'].includes(o.status);
      return o.status === filter;
    });

    return `
      <div class="choice-group" style="margin-bottom:14px;">
        ${[
          ['active', '🔥 Active Queue'],
          ['all', 'All Orders'],
          ['pending', 'Pending'],
          ['preparing', 'Preparing'],
          ['ready', 'Ready'],
          ['completed', 'Completed'],
          ['cancelled', 'Cancelled']
        ]
          .map(
            ([k, lbl]) => `
          <button class="choice-pill ${filter === k ? 'active' : ''}" data-order-filter="${k}">${lbl}</button>`
          )
          .join('')}
      </div>

      ${
        list.length === 0
          ? `<div class="panel" style="text-align:center;padding:30px;color:var(--muted);">No orders in this queue.</div>`
          : `<div class="admin-grid">
          ${list
            .map((o) => {
              const next = nextActionFor(o);
              return `
            <article class="order-card" style="margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${escapeHtml(o.orderNumber)} · ${escapeHtml(o.fulfillmentType.toUpperCase())}</strong>
                <span class="status-badge status-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>
              </div>
              <div style="font-size:12.5px;color:var(--muted);margin:4px 0 8px;">
                ${escapeHtml(o.customerName)} (${escapeHtml(o.customerPhone)}) • ${escapeHtml(formatTime(o.createdAt))}
                ${o.tableNumber ? `<br/>🪑 <strong>${escapeHtml(o.tableNumber)}</strong>` : ''}
                ${o.vehicleInfo ? `<br/>🚗 <strong>${escapeHtml(o.vehicleInfo)}</strong>` : ''}
                ${o.deliveryAddress ? `<br/>📍 ${escapeHtml(o.deliveryAddress)} ${o.noContactDelivery ? '(No-Contact)' : ''}` : ''}
              </div>
              <div style="background:var(--cream);padding:8px 10px;border-radius:8px;font-size:13px;margin-bottom:10px;">
                ${o.items
                  .map(
                    (it) => `
                  <div><strong>${it.quantity}×</strong> ${escapeHtml(it.itemName)} ${it.variantName ? `(${escapeHtml(it.variantName)})` : ''}
                    ${it.addons?.length ? `<span style="color:var(--muted);font-size:11.5px;"> +${it.addons.map((x) => escapeHtml(x.name)).join(', ')}</span>` : ''}
                    ${it.specialInstructions ? `<div style="color:var(--red);font-size:11.5px;">Note: ${escapeHtml(it.specialInstructions)}</div>` : ''}
                  </div>`
                  )
                  .join('')}
                ${o.notes ? `<div style="color:var(--red);font-size:12px;margin-top:4px;">Order Note: ${escapeHtml(o.notes)}</div>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:13.5px;margin-bottom:10px;">
                <span>${escapeHtml(o.paymentMethod.toUpperCase())} (${escapeHtml(o.paymentStatus)})</span>
                <strong>${formatINR(o.total)}</strong>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${next ? `<button class="btn btn-success" data-advance-order="${o.id}" data-next-status="${next.status}" style="flex:1;">${next.label}</button>` : ''}
                <button class="btn btn-secondary" data-kot-order="${o.id}">🧾 KOT</button>
                ${!['completed', 'cancelled'].includes(o.status) ? `<button class="btn btn-secondary" style="color:var(--red);" data-admin-cancel="${o.id}">Cancel</button>` : ''}
              </div>
            </article>`;
            })
            .join('')}
        </div>`
      }
    `;
  };

  const renderMenuTab = () => {
    const q = (ad.menuSearch || '').toLowerCase();
    const items = state.menuItems.filter((m) =>
      !q || `${m.name} ${m.categoryName}`.toLowerCase().includes(q)
    );
    return `
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <input type="search" id="admin-menu-search" value="${escapeHtml(ad.menuSearch || '')}" placeholder="Filter menu items..." style="padding:8px 12px;border-radius:10px;border:1px solid var(--border);min-width:240px;" />
          <button class="btn btn-primary" id="admin-add-item">+ Add New Menu Item</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Price</th>
                <th>Veg</th>
                <th>Bestseller</th>
                <th>Stock</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (m) => `
                <tr>
                  <td><strong>${escapeHtml(m.name)}</strong></td>
                  <td>${escapeHtml(m.categoryName)}</td>
                  <td>${m.variants ? m.variants.map((v) => formatINR(v.price)).join(' / ') : formatINR(m.price)}</td>
                  <td>${m.isVeg ? '🌿 Veg' : '🍗 Non-Veg'}</td>
                  <td>
                    <button class="btn btn-secondary" style="padding:4px 9px;font-size:12px;" data-toggle-pop="${m.id}">
                      ${m.isPopular ? '★ Yes' : 'No'}
                    </button>
                  </td>
                  <td>
                    <button class="btn ${m.isAvailable ? 'btn-success' : 'btn-secondary'}" style="padding:4px 10px;font-size:12px;" data-toggle-stock="${m.id}">
                      ${m.isAvailable ? 'In Stock' : 'Sold Out'}
                    </button>
                  </td>
                  <td>
                    <button class="btn btn-secondary" style="padding:4px 9px;font-size:12px;" data-edit-item="${m.id}">Edit</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  };

  const renderSettingsTab = () => {
    const s = state.settings;
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;">
        <section class="panel">
          <h3 style="margin-top:0;">Store & Fulfillment Controls</h3>
          <form id="admin-settings-form">
            <div class="field">
              <label><input type="checkbox" name="acceptingOrders" ${s.acceptingOrders === 'true' ? 'checked' : ''} /> Accepting Online Orders</label>
            </div>
            <div class="field">
              <label><input type="checkbox" name="deliveryEnabled" ${s.deliveryEnabled === 'true' ? 'checked' : ''} /> Delivery Service Enabled</label>
            </div>
            <div class="field">
              <label><input type="checkbox" name="enforceDeliveryWindow" ${s.enforceDeliveryWindow === 'true' ? 'checked' : ''} /> Strictly enforce 4:00 PM – 10:30 PM ASAP delivery window</label>
            </div>
            <div class="field-row">
              <div class="field">
                <label>GST (%)</label>
                <input type="number" name="gstPercent" step="0.5" value="${escapeHtml(s.gstPercent ?? '0')}" />
              </div>
              <div class="field">
                <label>Base Prep Time (mins)</label>
                <input type="number" name="basePrepMinutes" value="${escapeHtml(s.basePrepMinutes || '15')}" />
              </div>
            </div>
            <div class="field-row">
              <div class="field">
                <label>Delivery Fee (₹)</label>
                <input type="number" name="deliveryFee" value="${escapeHtml(s.deliveryFee || '30')}" />
              </div>
              <div class="field">
                <label>Free Delivery Above (₹)</label>
                <input type="number" name="freeDeliveryAbove" value="${escapeHtml(s.freeDeliveryAbove || '500')}" />
              </div>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Save Store Settings</button>
          </form>
        </section>

        <section class="panel">
          <h3 style="margin-top:0;">Promo Codes</h3>
          ${ad.promos
            .map(
              (p) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
              <div>
                <strong>${escapeHtml(p.code)}</strong>
                <div style="font-size:12px;color:var(--muted);">${escapeHtml(p.description)} (Min ₹${p.min_order})</div>
              </div>
              <button class="btn ${p.is_active ? 'btn-success' : 'btn-secondary'}" style="padding:4px 10px;font-size:12px;" data-toggle-promo="${escapeHtml(p.code)}" data-active="${p.is_active}">
                ${p.is_active ? 'Active' : 'Paused'}
              </button>
            </div>`
            )
            .join('')}
          <form id="admin-promo-form" style="margin-top:14px;">
            <div class="field-row">
              <div class="field"><label>New Code</label><input type="text" name="code" required placeholder="CAFE15" /></div>
              <div class="field"><label>Min Order (₹)</label><input type="number" name="minOrder" value="150" /></div>
            </div>
            <div class="field-row">
              <div class="field">
                <label>Type</label>
                <select name="discountType"><option value="flat">Flat ₹</option><option value="percent">Percent %</option></select>
              </div>
              <div class="field"><label>Value</label><input type="number" name="discountValue" required value="30" /></div>
            </div>
            <div class="field"><label>Description</label><input type="text" name="description" required placeholder="₹30 off evening snacks" /></div>
            <button type="submit" class="btn btn-dark" style="width:100%;">Add Promo Code</button>
          </form>
        </section>
      </div>
    `;
  };

  const renderInquiriesTab = () => `
    <div class="panel">
      <h3 style="margin-top:0;">Occasion & Party Catering Inquiries</h3>
      ${
        ad.inquiries.length === 0
          ? '<p style="color:var(--muted);">No occasion inquiries yet.</p>'
          : `<div class="table-wrap">
          <table>
            <thead><tr><th>Contact</th><th>Occasion</th><th>Date</th><th>Guests</th><th>Notes</th><th>Status</th></tr></thead>
            <tbody>
              ${ad.inquiries
                .map(
                  (iq) => `
                <tr>
                  <td><strong>${escapeHtml(iq.contact_name)}</strong><br/><span style="font-size:12px;">${escapeHtml(iq.contact_phone)}</span></td>
                  <td>${escapeHtml(iq.occasion_type)}</td>
                  <td>${escapeHtml(iq.event_date)}</td>
                  <td>${iq.guest_count}</td>
                  <td>${escapeHtml(iq.notes)}</td>
                  <td>
                    <select data-inquiry-status="${iq.id}">
                      ${['new', 'contacted', 'confirmed', 'closed']
                        .map((st) => `<option value="${st}" ${iq.status === st ? 'selected' : ''}>${st}</option>`)
                        .join('')}
                    </select>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      }
    </div>
  `;

  const renderAnalyticsTab = () => `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;">
      <section class="panel">
        <h3 style="margin-top:0;">Fulfillment Mix</h3>
        ${a.fulfillmentMix
          .map(
            (m) => `
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);">
            <strong>${escapeHtml(m.type.toUpperCase())}</strong>
            <span>${m.count} orders • <strong>${formatINR(m.revenue)}</strong></span>
          </div>`
          )
          .join('')}
      </section>
      <section class="panel">
        <h3 style="margin-top:0;">Top Selling Menu Items</h3>
        ${a.topItems
          .map(
            (it) => `
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);">
            <span>${escapeHtml(it.name)}</span>
            <span><strong>${it.unitsSold} sold</strong> (${formatINR(it.revenue)})</span>
          </div>`
          )
          .join('')}
      </section>
    </div>
  `;

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
      <div>
        <h2 style="margin:0;">☕ Freshly Cafe — Admin & Kitchen Portal</h2>
        <div style="font-size:13px;color:var(--muted);">Signed in as <strong>${escapeHtml(state.admin.name)}</strong> • Live SSE kitchen sync active</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-secondary" id="admin-refresh-btn">↻ Refresh</button>
        <button class="btn btn-dark" id="admin-logout-btn">Sign Out Admin</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Active Kitchen Queue</div><div class="kpi-val">${a.summary.activeOrders}</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Revenue</div><div class="kpi-val">${formatINR(a.summary.totalRevenue)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Orders</div><div class="kpi-val">${a.summary.totalOrders}</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Order Value</div><div class="kpi-val">${formatINR(a.summary.avgOrderValue)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Menu Availability</div><div class="kpi-val">${a.itemStats.availableItems} / ${a.itemStats.totalItems}</div></div>
    </section>

    <div class="admin-tabs">
      ${[
        ['orders', `Live Orders (${a.summary.activeOrders})`],
        ['menu', 'Menu & Stock'],
        ['settings', 'Store & Promos'],
        ['inquiries', `Occasions (${ad.inquiries.length})`],
        ['analytics', 'Analytics']
      ]
        .map(
          ([k, lbl]) => `
        <button class="mode-pill ${activeTab === k ? 'active' : ''}" data-admin-tab="${k}">${lbl}</button>`
        )
        .join('')}
    </div>

    ${activeTab === 'orders' ? renderOrdersTab() : ''}
    ${activeTab === 'menu' ? renderMenuTab() : ''}
    ${activeTab === 'settings' ? renderSettingsTab() : ''}
    ${activeTab === 'inquiries' ? renderInquiriesTab() : ''}
    ${activeTab === 'analytics' ? renderAnalyticsTab() : ''}
  `;

  // Wire admin events
  document.getElementById('admin-refresh-btn').onclick = () => renderAdminPortal(state, ctx);
  document.getElementById('admin-logout-btn').onclick = async () => {
    await apiRequest('/api/auth/admin/logout', { method: 'POST', body: '{}' });
    state.admin = null;
    ctx.afterAdminLogout();
    ctx.toast('Signed out of Admin Portal.');
    renderAdminPortal(state, ctx);
  };

  document.querySelectorAll('[data-admin-tab]').forEach((b) => {
    b.onclick = () => {
      state.adminData.tab = b.dataset.adminTab;
      renderAdminPortal(state, ctx);
    };
  });

  document.querySelectorAll('[data-order-filter]').forEach((b) => {
    b.onclick = () => {
      state.adminData.orderFilter = b.dataset.orderFilter;
      renderAdminPortal(state, ctx);
    };
  });

  document.querySelectorAll('[data-advance-order]').forEach((b) => {
    b.onclick = async () => {
      try {
        await apiRequest(`/api/admin/orders/${b.dataset.advanceOrder}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: b.dataset.nextStatus })
        });
        ctx.toast(`Order updated to ${b.dataset.nextStatus}`);
        renderAdminPortal(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  });

  document.querySelectorAll('[data-admin-cancel]').forEach((b) => {
    b.onclick = async () => {
      try {
        await apiRequest(`/api/admin/orders/${b.dataset.adminCancel}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'cancelled', cancelReason: 'Cancelled by Freshly Cafe staff' })
        });
        ctx.toast('Order cancelled.');
        renderAdminPortal(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  });

  document.querySelectorAll('[data-kot-order]').forEach((b) => {
    b.onclick = () => {
      const ord = state.adminData.orders.find((x) => x.id === Number(b.dataset.kotOrder));
      if (ord) openKotModal(ord, ctx);
    };
  });

  const menuSearch = document.getElementById('admin-menu-search');
  if (menuSearch) {
    menuSearch.oninput = (e) => {
      state.adminData.menuSearch = e.target.value;
      renderAdminPortal(state, ctx);
      const next = document.getElementById('admin-menu-search');
      if (next) {
        next.focus();
        next.setSelectionRange(next.value.length, next.value.length);
      }
    };
  }

  const addBtn = document.getElementById('admin-add-item');
  if (addBtn) {
    addBtn.onclick = () =>
      openMenuEditorModal(null, state, ctx, async () => {
        await ctx.refreshMenu();
        renderAdminPortal(state, ctx);
      });
  }

  document.querySelectorAll('[data-edit-item]').forEach((b) => {
    b.onclick = () => {
      const item = state.menuItems.find((m) => m.id === Number(b.dataset.editItem));
      if (item) {
        openMenuEditorModal(item, state, ctx, async () => {
          await ctx.refreshMenu();
          renderAdminPortal(state, ctx);
        });
      }
    };
  });

  document.querySelectorAll('[data-toggle-stock]').forEach((b) => {
    b.onclick = async () => {
      const item = state.menuItems.find((m) => m.id === Number(b.dataset.toggleStock));
      if (!item) return;
      try {
        await apiRequest(`/api/admin/menu/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isAvailable: !item.isAvailable })
        });
        await ctx.refreshMenu();
        ctx.toast(`${item.name} marked ${!item.isAvailable ? 'In Stock' : 'Sold Out'}`);
        renderAdminPortal(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  });

  document.querySelectorAll('[data-toggle-pop]').forEach((b) => {
    b.onclick = async () => {
      const item = state.menuItems.find((m) => m.id === Number(b.dataset.togglePop));
      if (!item) return;
      await apiRequest(`/api/admin/menu/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPopular: !item.isPopular })
      });
      await ctx.refreshMenu();
      renderAdminPortal(state, ctx);
    };
  });

  const settingsForm = document.getElementById('admin-settings-form');
  if (settingsForm) {
    settingsForm.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const { settings } = await apiRequest('/api/admin/settings', {
          method: 'PATCH',
          body: JSON.stringify({
            acceptingOrders: f.acceptingOrders.checked,
            deliveryEnabled: f.deliveryEnabled.checked,
            enforceDeliveryWindow: f.enforceDeliveryWindow.checked,
            gstPercent: f.gstPercent.value,
            basePrepMinutes: f.basePrepMinutes.value,
            deliveryFee: f.deliveryFee.value,
            freeDeliveryAbove: f.freeDeliveryAbove.value
          })
        });
        state.settings = settings;
        ctx.toast('Store settings saved!');
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  }

  document.querySelectorAll('[data-toggle-promo]').forEach((b) => {
    b.onclick = async () => {
      const currentlyActive = b.dataset.active === '1';
      await apiRequest(`/api/admin/promos/${b.dataset.togglePromo}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentlyActive })
      });
      ctx.toast(`Promo ${b.dataset.togglePromo} updated`);
      renderAdminPortal(state, ctx);
    };
  });

  const promoForm = document.getElementById('admin-promo-form');
  if (promoForm) {
    promoForm.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await apiRequest('/api/admin/promos', {
          method: 'POST',
          body: JSON.stringify({
            code: f.code.value,
            minOrder: Number(f.minOrder.value),
            discountType: f.discountType.value,
            discountValue: Number(f.discountValue.value),
            description: f.description.value
          })
        });
        ctx.toast('Promo code created!');
        renderAdminPortal(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  }

  document.querySelectorAll('[data-inquiry-status]').forEach((sel) => {
    sel.onchange = async () => {
      await apiRequest(`/api/admin/inquiries/${sel.dataset.inquiryStatus}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: sel.value })
      });
      ctx.toast('Inquiry status updated');
    };
  });
}
