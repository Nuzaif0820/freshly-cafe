import { apiRequest, escapeHtml, formatINR, subscribeEvents } from './api.js';
import {
  openCartDrawer,
  openCustomerAuthModal,
  renderCustomerOrders,
  renderCustomerStorefront,
  renderOccasionsAndReviews
} from './customer.js';
import { renderAdminPortal } from './admin.js';

const CART_STORAGE_KEY = 'freshly_cafe_cart_v1';

function loadSavedCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

const state = {
  route: window.location.hash || '#/',
  settings: {},
  categories: [],
  menuItems: [],
  promos: [],
  reviews: [],
  customer: null,
  admin: null,
  customerOrders: [],
  cart: loadSavedCart(),
  filters: {
    category: 'all',
    search: '',
    vegOnly: false,
    popularOnly: false,
    favoritesOnly: false,
    sort: 'featured',
    viewMode: 'grid'
  },
  checkout: {
    fulfillmentType: 'takeaway',
    noContactDelivery: false,
    tableNumber: '',
    vehicleInfo: '',
    deliveryAddress: '',
    scheduleSlot: 'ASAP',
    paymentMethod: 'upi',
    promoCode: '',
    customerName: '',
    customerPhone: '',
    notes: ''
  },
  adminData: {
    tab: 'orders',
    orderFilter: 'active',
    menuSearch: '',
    orders: [],
    analytics: {
      summary: { activeOrders: 0, totalRevenue: 0, totalOrders: 0, avgOrderValue: 0 },
      itemStats: { availableItems: 0, totalItems: 0 },
      fulfillmentMix: [],
      topItems: []
    },
    promos: [],
    inquiries: []
  }
};

let customerSseStop = null;
let adminSseStop = null;

function toast(msg, isError = false) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function setModal(html) {
  const root = document.getElementById('modal-root');
  if (!html) {
    root.innerHTML = '';
    return;
  }
  root.innerHTML = `<div class="backdrop" id="modal-backdrop">${html}</div>`;
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.onclick = () => setModal(null);
  });
  const backdrop = document.getElementById('modal-backdrop');
  backdrop.onclick = (e) => {
    if (e.target === backdrop) setModal(null);
  };
}

function setDrawer(html) {
  const root = document.getElementById('drawer-root');
  if (!html) {
    root.innerHTML = '';
    return;
  }
  root.innerHTML = `<div class="drawer-backdrop" id="drawer-backdrop">${html}</div>`;
  root.querySelectorAll('[data-close-drawer]').forEach((btn) => {
    btn.onclick = () => setDrawer(null);
  });
  const backdrop = document.getElementById('drawer-backdrop');
  backdrop.onclick = (e) => {
    if (e.target === backdrop) setDrawer(null);
  };
}

function saveCart() {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
}

function addToCart(line) {
  const key = JSON.stringify([
    line.menuItemId,
    line.variantName,
    line.addons,
    line.spiceLevel,
    line.sweetnessLevel,
    line.specialInstructions
  ]);
  const existing = state.cart.find(
    (c) =>
      JSON.stringify([
        c.menuItemId,
        c.variantName,
        c.addons,
        c.spiceLevel,
        c.sweetnessLevel,
        c.specialInstructions
      ]) === key
  );
  if (existing) {
    existing.quantity += line.quantity;
  } else {
    state.cart.push(line);
  }
  saveCart();
  renderTopbar();
}

function renderTopbar() {
  const topbar = document.getElementById('topbar');
  const route = state.route || '#/';
  const cartCount = state.cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = state.cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  const logoUrl = state.settings.logoUrl || '';
  topbar.innerHTML = `
    <div class="topbar-inner">
      <div class="brand" id="brand-home">
        <div class="brand-badge">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Freshly Cafe" onerror="this.remove();" />` : '☕'}
        </div>
        <div>
          <div class="brand-title">Freshly Cafe</div>
          <div class="brand-sub">Kavradi Proper • Kandlur • Online Ordering 5 PM – 10:30 PM</div>
        </div>
      </div>

      <nav class="nav-links">
        <a href="#/" class="nav-btn ${route === '#/' || route === '' ? 'active' : ''}">Menu</a>
        <a href="#/orders" class="nav-btn ${route === '#/orders' ? 'active' : ''}">My Orders</a>
        <a href="#/occasions" class="nav-btn ${route === '#/occasions' ? 'active' : ''}">Occasions & Reviews</a>

        ${
          state.customer
            ? `<button type="button" class="nav-btn" id="cust-logout-btn" title="Signed in as ${escapeHtml(state.customer.email)}">👤 ${escapeHtml(state.customer.name.split(' ')[0])} (Sign Out)</button>`
            : `<button type="button" class="nav-btn" id="cust-login-btn">Customer Sign In</button>`
        }

        <a href="#/admin" class="nav-btn admin-pill ${route === '#/admin' ? 'active' : ''}">
          ${state.admin ? '🛠️ Admin Dashboard' : '🔐 Admin Login'}
        </a>

        <button type="button" class="cart-btn" id="open-cart-btn">
          🛒 Cart (${cartCount})${cartTotal > 0 ? ` · ${formatINR(cartTotal)}` : ''}
        </button>
      </nav>
    </div>
  `;

  document.getElementById('brand-home').onclick = () => navigate('#/');
  document.getElementById('open-cart-btn').onclick = () => openCartDrawer(state, ctx);

  const loginBtn = document.getElementById('cust-login-btn');
  if (loginBtn) {
    loginBtn.onclick = () => openCustomerAuthModal(state, ctx, 'login');
  }
  const logoutBtn = document.getElementById('cust-logout-btn');
  if (logoutBtn) {
    logoutBtn.onclick = async () => {
      await apiRequest('/api/auth/customer/logout', { method: 'POST', body: '{}' });
      state.customer = null;
      state.customerOrders = [];
      if (customerSseStop) customerSseStop();
      customerSseStop = null;
      toast('Signed out of customer account.');
      renderTopbar();
      renderCurrentRoute();
    };
  }
}

async function refreshMenu() {
  const { categories, items } = await apiRequest('/api/menu');
  state.categories = categories;
  state.menuItems = items;
}

function connectCustomerSse() {
  if (customerSseStop) customerSseStop();
  if (!state.customer) return;
  customerSseStop = subscribeEvents('customer', {
    order_updated: (order) => {
      const idx = state.customerOrders.findIndex((o) => o.id === order.id);
      if (idx >= 0) state.customerOrders[idx] = order;
      else state.customerOrders.unshift(order);
      toast(`Order ${order.orderNumber} is now ${order.status.toUpperCase()}!`);
      if (state.route === '#/orders') renderCurrentRoute();
    },
    menu_updated: async () => {
      await refreshMenu();
      if (state.route === '#/' || state.route === '') renderCurrentRoute();
    },
    settings_updated: (settings) => {
      state.settings = settings;
      if (state.route === '#/' || state.route === '') renderCurrentRoute();
    }
  });
}

function connectAdminSse() {
  if (adminSseStop) adminSseStop();
  if (!state.admin) return;
  adminSseStop = subscribeEvents('admin', {
    order_created: (order) => {
      toast(`🔔 New Order ${order.orderNumber} (${order.fulfillmentType}) — ${formatINR(order.total)}`);
      if (state.route === '#/admin') renderAdminPortal(state, ctx);
    },
    order_updated: () => {
      if (state.route === '#/admin') renderAdminPortal(state, ctx);
    },
    inquiry_created: (iq) => {
      toast(`🎉 New Occasion Inquiry from ${iq.contact_name}`);
      if (state.route === '#/admin') renderAdminPortal(state, ctx);
    }
  });
}

async function afterCustomerAuth() {
  await refreshMenu();
  connectCustomerSse();
  renderTopbar();
  renderCurrentRoute();
}

async function afterAdminAuth() {
  connectAdminSse();
  renderTopbar();
}

function afterAdminLogout() {
  if (adminSseStop) adminSseStop();
  adminSseStop = null;
  renderTopbar();
}

function navigate(hash) {
  window.location.hash = hash;
}

function renderCurrentRoute() {
  state.route = window.location.hash || '#/';
  renderTopbar();

  if (state.route === '#/admin') {
    renderAdminPortal(state, ctx);
  } else if (state.route === '#/orders') {
    renderCustomerOrders(state, ctx);
  } else if (state.route === '#/occasions') {
    renderOccasionsAndReviews(state, ctx);
  } else {
    renderCustomerStorefront(state, ctx);
  }
}

const ctx = {
  toast,
  setModal,
  setDrawer,
  saveCart,
  addToCart,
  renderTopbar,
  refreshMenu,
  afterCustomerAuth,
  afterAdminAuth,
  afterAdminLogout,
  navigate
};

async function init() {
  try {
    const [boot, menu] = await Promise.all([
      apiRequest('/api/bootstrap'),
      apiRequest('/api/menu')
    ]);
    state.settings = boot.settings;
    state.promos = boot.promos;
    state.reviews = boot.reviews;
    state.customer = boot.customer;
    state.admin = boot.admin;
    state.categories = menu.categories;
    state.menuItems = menu.items;

    connectCustomerSse();
    connectAdminSse();
    window.addEventListener('hashchange', renderCurrentRoute);
    renderCurrentRoute();
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div class="panel" style="max-width:500px;margin:40px auto;text-align:center;">
        <h2>Unable to load Freshly Cafe</h2>
        <p>${escapeHtml(err.message)}</p>
      </div>`;
  }
}

init();
