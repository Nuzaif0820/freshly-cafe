import {
  apiRequest,
  escapeHtml,
  formatINR,
  playOrderChime,
  sendDesktopNotification,
  subscribeEvents,
  unlockAudio
} from './api.js';
import {
  openCartDrawer,
  openCustomerAuthModal,
  renderCustomerOrders,
  renderCustomerStorefront,
  renderOccasionsAndReviews
} from './customer.js';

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
  }
};

let customerSseStop = null;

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

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

function openGetAppModal() {
  setModal(`
    <div class="modal">
      <div class="modal-header">
        <h3>📲 Get Freshly Cafe App</h3>
        <button class="icon-close" data-close-modal>✕</button>
      </div>
      <p style="font-size:13.5px;color:var(--muted);margin-top:0;">
        Install Freshly Cafe directly on your phone — no Google Play or App Store required!
      </p>

      <div class="panel" style="margin-bottom:12px;">
        <strong>🤖 Android Phone (Direct APK)</strong>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 10px;">
          Download and install the signed Android app directly.
        </p>
        <a href="/downloads/freshly-cafe-customer.apk" download="Freshly-Cafe.apk" class="btn btn-swiggy" style="display:inline-block;">
          ⬇ Download Android App (.apk)
        </a>
      </div>

      <div class="panel" style="margin-bottom:12px;">
        <strong>🍎 iPhone / iPad (Safari App)</strong>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 0;">
          1. Open this page in <strong>Safari</strong>.<br/>
          2. Tap the <strong>Share (⬆️)</strong> button → <strong>Add to Home Screen</strong>.
        </p>
      </div>

      ${
        deferredInstallPrompt
          ? `<button type="button" class="btn btn-dark" id="pwa-install-btn" style="width:100%;">⚡ Install Instant Web App</button>`
          : ''
      }
    </div>
  `);

  const pwaBtn = document.getElementById('pwa-install-btn');
  if (pwaBtn && deferredInstallPrompt) {
    pwaBtn.onclick = async () => {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      setModal(null);
    };
  }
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
        <button type="button" class="nav-btn" id="get-app-btn">📲 Get App</button>

        ${
          state.customer
            ? `<button type="button" class="nav-btn" id="cust-logout-btn" title="Signed in as ${escapeHtml(state.customer.email)}">👤 ${escapeHtml(state.customer.name.split(' ')[0])} (Sign Out)</button>`
            : `<button type="button" class="nav-btn" id="cust-login-btn">Sign In / Register</button>`
        }

        <button type="button" class="cart-btn" id="open-cart-btn">
          🛒 Cart (${cartCount})${cartTotal > 0 ? ` · ${formatINR(cartTotal)}` : ''}
        </button>
      </nav>
    </div>
  `;

  document.getElementById('brand-home').onclick = () => navigate('#/');
  document.getElementById('open-cart-btn').onclick = () => openCartDrawer(state, ctx);
  document.getElementById('get-app-btn').onclick = () => openGetAppModal();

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
      toast('Signed out.');
      renderTopbar();
      renderCurrentRoute();
    };
  }

  renderMobileBottomNav(route, cartCount);
}

function renderMobileBottomNav(route, cartCount) {
  const nav = document.getElementById('mobile-bottom-nav');
  if (!nav) return;
  nav.innerHTML = `
    <a href="#/" class="mobile-tab ${route === '#/' || route === '' ? 'active' : ''}">
      <span class="ico">🍽️</span><span>Menu</span>
    </a>
    <a href="#/orders" class="mobile-tab ${route === '#/orders' ? 'active' : ''}">
      <span class="ico">📦</span><span>Orders</span>
    </a>
    <a href="#/occasions" class="mobile-tab ${route === '#/occasions' ? 'active' : ''}">
      <span class="ico">🎉</span><span>Occasions</span>
    </a>
    <button type="button" class="mobile-tab" id="mob-cart-btn">
      <span class="ico">🛒</span><span>Cart (${cartCount})</span>
    </button>
    <button type="button" class="mobile-tab" id="mob-auth-btn">
      <span class="ico">👤</span><span>${state.customer ? escapeHtml(state.customer.name.split(' ')[0]) : 'Account'}</span>
    </button>
  `;
  document.getElementById('mob-cart-btn').onclick = () => openCartDrawer(state, ctx);
  document.getElementById('mob-auth-btn').onclick = () => {
    if (state.customer) {
      navigate('#/orders');
    } else {
      openCustomerAuthModal(state, ctx, 'login');
    }
  };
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
      playOrderChime();
      sendDesktopNotification(
        `Order ${order.orderNumber} Update`,
        `Your order is now ${order.status.replaceAll('-', ' ').toUpperCase()}!`
      );
      toast(`🔔 Order ${order.orderNumber} is now ${order.status.replaceAll('-', ' ').toUpperCase()}!`);
      renderCurrentRoute();
    },
    order_deleted: ({ id }) => {
      state.customerOrders = state.customerOrders.filter((o) => o.id !== id);
      renderCurrentRoute();
    },
    orders_cleared: () => {
      state.customerOrders = [];
      renderCurrentRoute();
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

async function refreshCustomerOrders() {
  if (!state.customer) {
    state.customerOrders = [];
    return;
  }
  try {
    const { orders } = await apiRequest('/api/orders/my');
    state.customerOrders = orders;
  } catch {
    // Ignore transient fetch errors
  }
}

async function afterCustomerAuth() {
  unlockAudio();
  await Promise.all([refreshMenu(), refreshCustomerOrders()]);
  connectCustomerSse();
  renderTopbar();
  renderCurrentRoute();
}

function navigate(hash) {
  window.location.hash = hash;
}

function renderCurrentRoute() {
  state.route = window.location.hash || '#/';
  renderTopbar();

  if (state.route === '#/orders') {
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
  navigate
};

async function init() {
  document.addEventListener('pointerdown', () => unlockAudio(), { once: true });
  try {
    const [boot, menu] = await Promise.all([
      apiRequest('/api/bootstrap'),
      apiRequest('/api/menu')
    ]);
    state.settings = boot.settings;
    state.promos = boot.promos;
    state.reviews = boot.reviews;
    state.customer = boot.customer;
    state.categories = menu.categories;
    state.menuItems = menu.items;

    await refreshCustomerOrders();
    connectCustomerSse();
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
