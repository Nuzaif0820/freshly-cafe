import { apiRequest, escapeHtml, formatINR, formatTime, playKitchenBuzzer, timeAgo, unlockAudio } from './api.js';

function nextActionFor(order) {
  switch (order.status) {
    case 'pending':
      return { status: 'confirmed', label: '✔ Accept Order', cls: 'btn-swiggy' };
    case 'confirmed':
      return { status: 'preparing', label: '🔥 Start Preparing', cls: 'btn-primary' };
    case 'preparing':
      return order.fulfillmentType === 'delivery'
        ? { status: 'out-for-delivery', label: '🛵 Dispatch Rider', cls: 'btn-success' }
        : { status: 'ready', label: '✅ Mark Food Ready', cls: 'btn-success' };
    case 'ready':
    case 'out-for-delivery':
      return { status: 'completed', label: '🎉 Complete Order', cls: 'btn-dark' };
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
        <div class="field">
          <label>Custom Image URL (leave blank for built-in image)</label>
          <input type="text" name="imageUrl" value="${escapeHtml(item.imageUrl && !item.imageUrl.startsWith('/api/item-image/') ? item.imageUrl : '')}" placeholder="https://... (optional)" />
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
      imageUrl: f.imageUrl.value.trim(),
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

function openDeleteConfirmModal(title, message, onConfirm, ctx) {
  ctx.setModal(`
    <div class="modal">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button class="icon-close" data-close-modal>✕</button>
      </div>
      <p style="margin-top:0;color:var(--muted);">${escapeHtml(message)}</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
        <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
        <button type="button" class="btn btn-primary" id="confirm-delete-btn">Yes, Delete</button>
      </div>
    </div>
  `);
  document.getElementById('confirm-delete-btn').onclick = async () => {
    ctx.setModal(null);
    await onConfirm();
  };
}

function openAlterOrderModal(order, state, ctx, onSaved) {
  const draftItems = order.items.map((it) => ({
    menuItemId: it.menuItemId,
    itemName: it.itemName,
    variantName: it.variantName || '',
    addons: (it.addons || []).map((a) => a.name),
    spiceLevel: it.spiceLevel || '',
    sweetnessLevel: it.sweetnessLevel || '',
    specialInstructions: it.specialInstructions || '',
    unitPrice: Number(it.unitPrice),
    quantity: Number(it.quantity)
  }));

  let draftStatus = order.status;
  let draftMode = order.fulfillmentType;
  let draftName = order.customerName;
  let draftPhone = order.customerPhone;
  let draftTable = order.tableNumber || '';
  let draftVehicle = order.vehicleInfo || '';
  let draftAddress = order.deliveryAddress || '';
  let draftNotes = order.notes || '';
  let draftEta = order.estimatedMinutes || 15;

  const renderModal = () => {
    const estSubtotal = draftItems.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    ctx.setModal(`
      <div class="modal" style="max-width:600px;">
        <div class="modal-header">
          <h3>✏️ Alter Order ${escapeHtml(order.orderNumber)}</h3>
          <button class="icon-close" data-close-modal>✕</button>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Order Status</label>
            <select id="alter-status">
              ${['pending', 'confirmed', 'preparing', 'ready', 'out-for-delivery', 'completed', 'cancelled']
                .map((st) => `<option value="${st}" ${draftStatus === st ? 'selected' : ''}>${st.toUpperCase()}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>Fulfillment Type</label>
            <select id="alter-mode">
              ${[
                ['takeaway', 'Takeaway'],
                ['dine-in', 'Dine-In'],
                ['drive-through', 'Drive-Thru'],
                ['delivery', 'Delivery']
              ]
                .map(([k, lbl]) => `<option value="${k}" ${draftMode === k ? 'selected' : ''}>${lbl}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Customer Name</label>
            <input type="text" id="alter-name" value="${escapeHtml(draftName)}" />
          </div>
          <div class="field">
            <label>Customer Phone</label>
            <input type="text" id="alter-phone" value="${escapeHtml(draftPhone)}" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Table / Vehicle Info</label>
            <input type="text" id="alter-table" value="${escapeHtml(draftMode === 'drive-through' ? draftVehicle : draftTable)}" placeholder="Table # or Vehicle" />
          </div>
          <div class="field">
            <label>Est. Prep Time (mins)</label>
            <input type="number" id="alter-eta" min="1" max="180" value="${draftEta}" />
          </div>
        </div>
        ${
          draftMode === 'delivery'
            ? `<div class="field"><label>Delivery Address</label><input type="text" id="alter-addr" value="${escapeHtml(draftAddress)}" /></div>`
            : ''
        }
        <div class="field">
          <label>Order Items (${draftItems.length} lines · Est. Subtotal ${formatINR(estSubtotal)})</label>
          <div style="border:1px solid var(--border);border-radius:10px;padding:8px;max-height:200px;overflow:auto;">
            ${draftItems
              .map(
                (it, idx) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 4px;border-bottom:1px solid var(--border);">
                <div style="font-size:13px;">
                  <strong>${escapeHtml(it.itemName)}</strong> ${it.variantName ? `(${escapeHtml(it.variantName)})` : ''}
                  <div style="font-size:11.5px;color:var(--muted);">${formatINR(it.unitPrice)} each</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <button type="button" class="btn btn-secondary" style="padding:2px 9px;" data-alt-dec="${idx}">−</button>
                  <strong style="min-width:18px;text-align:center;">${it.quantity}</strong>
                  <button type="button" class="btn btn-secondary" style="padding:2px 9px;" data-alt-inc="${idx}">+</button>
                  ${
                    draftItems.length > 1
                      ? `<button type="button" class="btn btn-danger-outline" style="padding:2px 8px;font-size:12px;" data-alt-rem="${idx}">✕</button>`
                      : ''
                  }
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
        <div class="field">
          <label>+ Add Item to Order</label>
          <div style="display:flex;gap:8px;">
            <select id="alter-add-select" style="flex:1;">
              ${state.menuItems
                .filter((m) => m.isAvailable)
                .map((m) => `<option value="${m.id}">${escapeHtml(m.name)} (${formatINR(m.variants?.[0]?.price || m.price)})</option>`)
                .join('')}
            </select>
            <button type="button" class="btn btn-secondary" id="alter-add-btn">Add +</button>
          </div>
        </div>
        <div class="field">
          <label>Kitchen / Customer Notes</label>
          <input type="text" id="alter-notes" value="${escapeHtml(draftNotes)}" placeholder="Optional note..." />
        </div>
        <div style="display:flex;gap:10px;margin-top:10px;">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" class="btn btn-primary" id="alter-save-btn" style="flex:1;">✔ Save Altered Order</button>
        </div>
      </div>
    `);

    const syncInputs = () => {
      draftStatus = document.getElementById('alter-status').value;
      draftMode = document.getElementById('alter-mode').value;
      draftName = document.getElementById('alter-name').value;
      draftPhone = document.getElementById('alter-phone').value;
      const tblVal = document.getElementById('alter-table').value;
      if (draftMode === 'drive-through') draftVehicle = tblVal;
      else draftTable = tblVal;
      const addrEl = document.getElementById('alter-addr');
      if (addrEl) draftAddress = addrEl.value;
      draftEta = Number(document.getElementById('alter-eta').value || 15);
      draftNotes = document.getElementById('alter-notes').value;
    };

    document.getElementById('alter-mode').onchange = () => {
      syncInputs();
      renderModal();
    };
    document.querySelectorAll('[data-alt-dec]').forEach((b) => {
      b.onclick = () => {
        syncInputs();
        const idx = Number(b.dataset.altDec);
        if (draftItems[idx].quantity > 1) draftItems[idx].quantity -= 1;
        else if (draftItems.length > 1) draftItems.splice(idx, 1);
        renderModal();
      };
    });
    document.querySelectorAll('[data-alt-inc]').forEach((b) => {
      b.onclick = () => {
        syncInputs();
        draftItems[Number(b.dataset.altInc)].quantity += 1;
        renderModal();
      };
    });
    document.querySelectorAll('[data-alt-rem]').forEach((b) => {
      b.onclick = () => {
        syncInputs();
        if (draftItems.length > 1) draftItems.splice(Number(b.dataset.altRem), 1);
        renderModal();
      };
    });
    document.getElementById('alter-add-btn').onclick = () => {
      syncInputs();
      const id = Number(document.getElementById('alter-add-select').value);
      const item = state.menuItems.find((m) => m.id === id);
      if (!item) return;
      const variantName = item.variants?.[0]?.name || '';
      const unitPrice = Number(item.variants?.[0]?.price || item.price);
      const existingLine = draftItems.find((d) => d.menuItemId === item.id && d.variantName === variantName);
      if (existingLine) existingLine.quantity += 1;
      else {
        draftItems.push({
          menuItemId: item.id,
          itemName: item.name,
          variantName,
          addons: [],
          spiceLevel: '',
          sweetnessLevel: '',
          specialInstructions: '',
          unitPrice,
          quantity: 1
        });
      }
      renderModal();
    };

    document.getElementById('alter-save-btn').onclick = async () => {
      syncInputs();
      try {
        await apiRequest(`/api/admin/orders/${order.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: draftStatus,
            fulfillmentType: draftMode,
            customerName: draftName,
            customerPhone: draftPhone,
            tableNumber: draftMode === 'dine-in' ? draftTable : '',
            vehicleInfo: draftMode === 'drive-through' ? draftVehicle : '',
            deliveryAddress: draftMode === 'delivery' ? draftAddress : '',
            notes: draftNotes,
            estimatedMinutes: draftEta,
            items: draftItems.map((it) => ({
              menuItemId: it.menuItemId,
              quantity: it.quantity,
              variantName: it.variantName,
              addons: it.addons,
              spiceLevel: it.spiceLevel,
              sweetnessLevel: it.sweetnessLevel,
              specialInstructions: it.specialInstructions
            }))
          })
        });
        ctx.setModal(null);
        ctx.toast(`Updated order ${order.orderNumber}!`);
        await onSaved();
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  };

  renderModal();
}

export async function renderAdminPortal(state, ctx) {
  const root = document.getElementById('app');

  if (!state.admin) {
    root.innerHTML = `
      <div class="login-gate">
        <div style="text-align:center;margin-bottom:16px;">
          <div style="font-size:34px;">🔐</div>
          <h2 style="margin:6px 0 4px;">Freshly Cafe Partner Console</h2>
          <p style="margin:0;font-size:13px;color:var(--muted);">Staff & owner login for Kitchen Orders, Buzzer Alerts & Menu Stock</p>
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
          <button type="submit" class="btn btn-dark" style="width:100%;padding:11px;">Sign In to Partner Console</button>
        </form>
        <p style="text-align:center;margin:14px 0 0;font-size:12px;color:var(--muted);">
          Dedicated Freshly Cafe Admin & Kitchen Application (Port 3001)
        </p>
      </div>
    `;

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
  ctx.renderTopbar();

  const ad = state.adminData;
  const a = ad.analytics;
  const activeTab = ad.tab || 'orders';

  const pendingOrders = ad.orders.filter((o) => o.status === 'pending');
  const preparingOrders = ad.orders.filter((o) => ['confirmed', 'preparing'].includes(o.status));
  const readyOrders = ad.orders.filter((o) => ['ready', 'out-for-delivery'].includes(o.status));
  const pastOrders = ad.orders.filter((o) => ['completed', 'cancelled'].includes(o.status));

  const renderOrdersTab = () => {
    const filter = ad.orderFilter || 'active';
    const list = ad.orders.filter((o) => {
      if (filter === 'all') return true;
      if (filter === 'active') return !['completed', 'cancelled'].includes(o.status);
      if (filter === 'preparing') return ['confirmed', 'preparing'].includes(o.status);
      if (filter === 'ready') return ['ready', 'out-for-delivery'].includes(o.status);
      if (filter === 'past') return ['completed', 'cancelled'].includes(o.status);
      return o.status === filter;
    });

    return `
      ${
        pendingOrders.length > 0
          ? `<div class="buzzer-banner">
              <div>
                <strong style="font-size:16px;">🔔 ${pendingOrders.length} NEW ORDER${pendingOrders.length > 1 ? 'S' : ''} WAITING ACCEPTANCE!</strong>
                <div style="font-size:12.5px;opacity:0.92;">Kitchen buzzer active — accept orders promptly to start prep timer.</div>
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-secondary" id="banner-ring-btn">🔔 Ring Now</button>
                <button class="btn btn-dark" id="banner-accept-all">✔ Accept All Pending</button>
              </div>
            </div>`
          : ''
      }

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
        <div class="choice-group">
          ${[
            ['active', `🔥 Active (${pendingOrders.length + preparingOrders.length + readyOrders.length})`],
            ['pending', `🔔 New (${pendingOrders.length})`],
            ['preparing', `🍳 Preparing (${preparingOrders.length})`],
            ['ready', `📦 Ready / Dispatch (${readyOrders.length})`],
            ['past', `✓ Past (${pastOrders.length})`],
            ['all', `All (${ad.orders.length})`]
          ]
            .map(
              ([k, lbl]) => `
            <button class="choice-pill ${filter === k ? 'active' : ''}" data-order-filter="${k}">${lbl}</button>`
            )
            .join('')}
        </div>

        ${
          ad.orders.length > 0
            ? `<div style="display:flex;gap:8px;">
                ${pastOrders.length > 0 ? `<button class="btn btn-secondary" id="clear-past-orders">🧹 Clear Past (${pastOrders.length})</button>` : ''}
                <button class="btn btn-danger-outline" id="clear-all-orders">🗑️ Clear All Orders</button>
              </div>`
            : ''
        }
      </div>

      ${
        list.length === 0
          ? `<div class="panel" style="text-align:center;padding:34px;color:var(--muted);">
              <div style="font-size:32px;margin-bottom:6px;">🍽️</div>
              <strong>No orders in this queue</strong>
              <p style="margin:6px 0 0;font-size:13px;">New customer orders will ring automatically and appear here live.</p>
            </div>`
          : `<div class="admin-grid">
          ${list
            .map((o) => {
              const next = nextActionFor(o);
              const isRinging = o.status === 'pending';
              return `
            <article class="order-card ${isRinging ? 'ringing' : ''}" style="margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div>
                  <strong style="font-size:16px;">${escapeHtml(o.orderNumber)}</strong>
                  <span class="swiggy-pill-tag" style="margin-left:6px;">${escapeHtml(o.fulfillmentType)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="sla-chip">${escapeHtml(timeAgo(o.createdAt))}</span>
                  <span class="status-badge status-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>
                </div>
              </div>
              <div style="font-size:12.5px;color:var(--muted);margin:6px 0 8px;">
                <strong>${escapeHtml(o.customerName)}</strong> (${escapeHtml(o.customerPhone)}) • ${escapeHtml(formatTime(o.createdAt))}
                ${o.tableNumber ? `<br/>🪑 <strong>${escapeHtml(o.tableNumber)}</strong>` : ''}
                ${o.vehicleInfo ? `<br/>🚗 <strong>${escapeHtml(o.vehicleInfo)}</strong>` : ''}
                ${o.deliveryAddress ? `<br/>📍 ${escapeHtml(o.deliveryAddress)} ${o.noContactDelivery ? '(No-Contact)' : ''}` : ''}
              </div>
              <div style="background:var(--cream);padding:9px 11px;border-radius:8px;font-size:13px;margin-bottom:10px;">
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
                <strong style="font-size:16px;">${formatINR(o.total)}</strong>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${next ? `<button class="btn ${next.cls}" data-advance-order="${o.id}" data-next-status="${next.status}" style="flex:1;">${next.label}</button>` : ''}
                <button class="btn btn-secondary" data-alter-order="${o.id}" title="Alter order items or details">✏️ Alter</button>
                <button class="btn btn-secondary" data-kot-order="${o.id}">🧾 KOT</button>
                ${!['completed', 'cancelled'].includes(o.status) ? `<button class="btn btn-secondary" style="color:var(--red);" data-admin-cancel="${o.id}">Cancel</button>` : ''}
                <button class="btn btn-danger-outline" data-delete-order="${o.id}" data-order-num="${escapeHtml(o.orderNumber)}" title="Delete order">🗑️</button>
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
    const activeCat = ad.menuCategory || 'all';
    const stockFilter = ad.menuStockFilter || 'all';

    const items = state.menuItems.filter((m) => {
      if (activeCat !== 'all' && m.categorySlug !== activeCat) return false;
      if (stockFilter === 'in' && !m.isAvailable) return false;
      if (stockFilter === 'out' && m.isAvailable) return false;
      if (q && !`${m.name} ${m.categoryName} ${m.description || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const grouped = state.categories
      .map((cat) => ({
        cat,
        items: items.filter((m) => m.categorySlug === cat.slug || m.categoryId === cat.id)
      }))
      .filter((g) => g.items.length > 0);

    return `
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <input type="search" id="admin-menu-search" value="${escapeHtml(ad.menuSearch || '')}" placeholder="Search items, categories, descriptions..." style="padding:9px 14px;border-radius:999px;border:1.5px solid var(--border);min-width:260px;flex:1;max-width:420px;" />
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${[
              ['all', `All (${state.menuItems.length})`],
              ['in', `In Stock (${state.menuItems.filter((m) => m.isAvailable).length})`],
              ['out', `Sold Out (${state.menuItems.filter((m) => !m.isAvailable).length})`]
            ]
              .map(
                ([k, lbl]) => `
              <button type="button" class="choice-pill ${stockFilter === k ? 'active' : ''}" data-admin-stock="${k}">${lbl}</button>`
              )
              .join('')}
            <button type="button" class="btn btn-primary" id="admin-add-item">+ Add Item in Stock</button>
          </div>
        </div>

        <div class="cat-tabs" style="margin-bottom:14px;">
          <button type="button" class="cat-tab ${activeCat === 'all' ? 'active' : ''}" data-admin-cat="all">
            🍽️ All Categories (${state.menuItems.length})
          </button>
          ${state.categories
            .map((c) => {
              const cnt = state.menuItems.filter((m) => m.categorySlug === c.slug).length;
              return `<button type="button" class="cat-tab ${activeCat === c.slug ? 'active' : ''}" data-admin-cat="${escapeHtml(c.slug)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)} (${cnt})</button>`;
            })
            .join('')}
        </div>

        ${
          grouped.length === 0
            ? `<div style="text-align:center;padding:34px;color:var(--muted);">No menu items matched your search/filter.</div>`
            : grouped
                .map(({ cat, items: catItems }) => {
                  const inStockCount = catItems.filter((x) => x.isAvailable).length;
                  return `
              <section style="margin-bottom:22px;border:1px solid var(--border);border-radius:14px;overflow:hidden;">
                <div style="background:linear-gradient(90deg,var(--yellow-soft),#fff);padding:10px 14px;border-bottom:1px solid var(--border);border-left:4px solid var(--red);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                  <strong style="font-size:15px;color:var(--espresso);">${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</strong>
                  <span style="font-size:12px;font-weight:700;color:var(--muted);">${catItems.length} item(s) · ${inStockCount} in stock</span>
                </div>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Image</th>
                        <th>Item</th>
                        <th>Price</th>
                        <th>Veg</th>
                        <th>Bestseller</th>
                        <th>Stock</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${catItems
                        .map(
                          (m) => `
                        <tr>
                          <td><img class="admin-thumb" src="${escapeHtml(m.imageUrl)}" alt="${escapeHtml(m.name)}" loading="lazy" /></td>
                          <td><strong>${escapeHtml(m.name)}</strong>${m.description ? `<div style="font-size:11.5px;color:var(--muted);">${escapeHtml(m.description)}</div>` : ''}</td>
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
              </section>`;
                })
                .join('')
        }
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
              <label><input type="checkbox" name="enforceDeliveryWindow" ${s.enforceDeliveryWindow === 'true' ? 'checked' : ''} /> Strictly enforce 5:00 PM – 10:30 PM ASAP delivery window</label>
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
            <hr style="border:none;border-top:1px solid var(--border);margin:14px 0;" />
            <h4 style="margin:0 0 8px;">✨ Suggest App Update to Customers</h4>
            <div class="field-row">
              <div class="field">
                <label>App Version (Web & Mobile)</label>
                <input type="text" name="appVersion" value="${escapeHtml(s.appVersion || '2.1.0')}" placeholder="2.1.1" />
              </div>
              <div class="field">
                <label>Android Build #</label>
                <input type="number" name="androidVersionCode" value="${escapeHtml(s.androidVersionCode || '2')}" />
              </div>
            </div>
            <div class="field">
              <label>Update Headline</label>
              <input type="text" name="updateTitle" value="${escapeHtml(s.updateTitle || '')}" placeholder="New Menu & Speed Improvements" />
            </div>
            <div class="field">
              <label>What's New (Release Notes shown to users)</label>
              <textarea name="updateNotes" rows="2" placeholder="Describe the improvement so customers tap Update Now...">${escapeHtml(s.updateNotes || '')}</textarea>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Save Store Settings & Publish Update Info</button>
          </form>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <strong>🎛️ Kitchen Buzzer Sound</strong>
              <div style="font-size:12px;color:var(--muted);">Choose ringtone preset, volume & repeat speed</div>
            </div>
            <button type="button" class="btn btn-secondary" id="open-buzzer-settings-inline">Configure Buzzer Sound</button>
          </div>
        </section>

        <section class="panel">
          <h3 style="margin-top:0;">Promo Codes</h3>
          ${
            ad.promos.length === 0
              ? '<p style="color:var(--muted);font-size:13px;">No promo codes configured yet.</p>'
              : ad.promos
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
                  .join('')
          }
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
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <h3 style="margin:0;">Occasion & Party Catering Inquiries</h3>
        ${
          ad.inquiries.length > 0
            ? `<button type="button" class="btn btn-danger-outline" id="clear-all-inquiries">🗑️ Clear All Occasions (${ad.inquiries.length})</button>`
            : ''
        }
      </div>
      ${
        ad.inquiries.length === 0
          ? '<p style="color:var(--muted);">No occasion inquiries yet.</p>'
          : `<div class="table-wrap">
          <table>
            <thead><tr><th>Contact</th><th>Occasion</th><th>Date</th><th>Guests</th><th>Notes</th><th>Status</th><th>Delete</th></tr></thead>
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
                  <td>
                    <button type="button" class="btn btn-danger-outline" style="padding:4px 9px;font-size:12px;" data-delete-inquiry="${iq.id}" data-inquiry-name="${escapeHtml(iq.contact_name)}" title="Delete occasion inquiry">🗑️</button>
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
        ${
          a.fulfillmentMix.length === 0
            ? '<p style="color:var(--muted);">No order analytics yet.</p>'
            : a.fulfillmentMix
                .map(
                  (m) => `
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);">
            <strong>${escapeHtml(m.type.toUpperCase())}</strong>
            <span>${m.count} orders • <strong>${formatINR(m.revenue)}</strong></span>
          </div>`
                )
                .join('')
        }
      </section>
      <section class="panel">
        <h3 style="margin-top:0;">Top Selling Menu Items</h3>
        ${
          a.topItems.length === 0
            ? '<p style="color:var(--muted);">No item sales recorded yet.</p>'
            : a.topItems
                .map(
                  (it) => `
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);">
            <span>${escapeHtml(it.name)}</span>
            <span><strong>${it.unitsSold} sold</strong> (${formatINR(it.revenue)})</span>
          </div>`
                )
                .join('')
        }
      </section>
    </div>
  `;

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
      <div>
        <h2 style="margin:0;">☕ Freshly Cafe — Partner Kitchen Console</h2>
        <div style="font-size:13px;color:var(--muted);">Signed in as <strong>${escapeHtml(state.admin.name)}</strong> • Live SSE buzzer & kitchen sync active</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-secondary" id="admin-refresh-btn">↻ Refresh</button>
        <button class="btn btn-dark" id="admin-logout-btn">Sign Out</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">New (Ringing)</div><div class="kpi-val" style="color:${pendingOrders.length ? 'var(--red)' : 'var(--espresso)'};">${pendingOrders.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active Queue</div><div class="kpi-val">${a.summary.activeOrders}</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Revenue</div><div class="kpi-val">${formatINR(a.summary.totalRevenue)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Orders</div><div class="kpi-val">${a.summary.totalOrders}</div></div>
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

  document.getElementById('admin-refresh-btn').onclick = () => renderAdminPortal(state, ctx);
  document.getElementById('admin-logout-btn').onclick = async () => {
    await apiRequest('/api/auth/admin/logout', { method: 'POST', body: '{}' });
    state.admin = null;
    ctx.afterAdminLogout();
    ctx.toast('Signed out of Partner Console.');
    renderAdminPortal(state, ctx);
  };

  const ringBtn = document.getElementById('banner-ring-btn');
  if (ringBtn) {
    ringBtn.onclick = () => {
      unlockAudio();
      playKitchenBuzzer();
    };
  }

  const acceptAllBtn = document.getElementById('banner-accept-all');
  if (acceptAllBtn) {
    acceptAllBtn.onclick = async () => {
      for (const p of pendingOrders) {
        await apiRequest(`/api/admin/orders/${p.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'confirmed' })
        });
      }
      ctx.toast(`Accepted ${pendingOrders.length} pending order(s)!`);
      renderAdminPortal(state, ctx);
    };
  }

  const clearPastBtn = document.getElementById('clear-past-orders');
  if (clearPastBtn) {
    clearPastBtn.onclick = () =>
      openDeleteConfirmModal(
        'Clear Past Orders?',
        'This will permanently delete all completed and cancelled orders.',
        async () => {
          const res = await apiRequest('/api/admin/orders?scope=history', { method: 'DELETE' });
          ctx.toast(`Cleared ${res.deleted} past order(s).`);
          renderAdminPortal(state, ctx);
        },
        ctx
      );
  }

  const clearAllBtn = document.getElementById('clear-all-orders');
  if (clearAllBtn) {
    clearAllBtn.onclick = () =>
      openDeleteConfirmModal(
        'Clear ALL Order History?',
        'This will permanently delete every order for both Admin and Customers and reset order numbering.',
        async () => {
          const res = await apiRequest('/api/admin/orders?scope=all', { method: 'DELETE' });
          ctx.toast(`Deleted ${res.deleted} order(s).`);
          renderAdminPortal(state, ctx);
        },
        ctx
      );
  }

  document.querySelectorAll('[data-delete-order]').forEach((b) => {
    b.onclick = () => {
      const id = Number(b.dataset.deleteOrder);
      const num = b.dataset.orderNum;
      openDeleteConfirmModal(
        `Delete Order ${num}?`,
        `Are you sure you want to permanently remove ${num} from both Admin and Customer history?`,
        async () => {
          await apiRequest(`/api/admin/orders/${id}`, { method: 'DELETE' });
          ctx.toast(`Deleted order ${num}.`);
          renderAdminPortal(state, ctx);
        },
        ctx
      );
    };
  });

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

  document.querySelectorAll('[data-alter-order]').forEach((b) => {
    b.onclick = () => {
      const ord = state.adminData.orders.find((x) => x.id === Number(b.dataset.alterOrder));
      if (ord) {
        openAlterOrderModal(ord, state, ctx, () => renderAdminPortal(state, ctx));
      }
    };
  });

  document.querySelectorAll('[data-admin-cat]').forEach((b) => {
    b.onclick = () => {
      state.adminData.menuCategory = b.dataset.adminCat;
      renderAdminPortal(state, ctx);
    };
  });

  document.querySelectorAll('[data-admin-stock]').forEach((b) => {
    b.onclick = () => {
      state.adminData.menuStockFilter = b.dataset.adminStock;
      renderAdminPortal(state, ctx);
    };
  });

  const inlineBuzzerBtn = document.getElementById('open-buzzer-settings-inline');
  if (inlineBuzzerBtn && ctx.openBuzzerSettingsModal) {
    inlineBuzzerBtn.onclick = () => ctx.openBuzzerSettingsModal();
  }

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
            freeDeliveryAbove: f.freeDeliveryAbove.value,
            appVersion: f.appVersion.value.trim(),
            androidVersionCode: f.androidVersionCode.value,
            updateTitle: f.updateTitle.value.trim(),
            updateNotes: f.updateNotes.value.trim()
          })
        });
        state.settings = settings;
        ctx.toast('Store settings & app update info published!');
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

  document.querySelectorAll('[data-delete-inquiry]').forEach((b) => {
    b.onclick = () => {
      const id = Number(b.dataset.deleteInquiry);
      const who = b.dataset.inquiryName || `#${id}`;
      openDeleteConfirmModal(
        'Delete Occasion Inquiry?',
        `Permanently delete catering inquiry from ${who}?`,
        async () => {
          await apiRequest(`/api/admin/inquiries/${id}`, { method: 'DELETE' });
          ctx.toast(`Deleted occasion inquiry from ${who}.`);
          renderAdminPortal(state, ctx);
        },
        ctx
      );
    };
  });

  const clearInqBtn = document.getElementById('clear-all-inquiries');
  if (clearInqBtn) {
    clearInqBtn.onclick = () =>
      openDeleteConfirmModal(
        'Clear All Occasion Inquiries?',
        'Permanently delete every catering & party inquiry?',
        async () => {
          const res = await apiRequest('/api/admin/inquiries', { method: 'DELETE' });
          ctx.toast(`Cleared ${res.deleted} occasion inquiry(s).`);
          renderAdminPortal(state, ctx);
        },
        ctx
      );
  }
}
